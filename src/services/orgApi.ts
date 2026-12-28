/**
 * Organization workspace API client and parsers.
 *
 * Covers the multi-tenant org endpoints exposed by the backend:
 *   GET    /organizations/:orgId/vaults
 *   GET    /organizations/:orgId/members
 *   POST   /organizations/:orgId/members
 *   PATCH  /organizations/:orgId/members/:userId/role
 *   DELETE /organizations/:orgId/members/:userId
 *   POST   /organizations/:orgId/invitations
 *
 * Every response is validated before it reaches a page, and invalid rows are
 * dropped (logged, never rendered). Requests go through `apiRequest` so auth,
 * retries, timeouts and 401 refresh follow the same rules as the rest of the app.
 */
import {
  ApiError,
  apiRequest,
  isApiEnabled,
  parseApiVault,
  toVault,
  type ParseResult,
} from "./api";
import type { Vault } from "../types/vault";
import { logger } from "../utils/logger";

export type OrgRole = "owner" | "admin" | "member";

export const ORG_ROLES: readonly OrgRole[] = ["owner", "admin", "member"];

export interface OrgMember {
  userId: string;
  role: OrgRole;
  email?: string;
  name?: string;
  walletAddress?: string;
}

export interface OrgVaultFilter {
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface OrgVaultsPage {
  items: Vault[];
  total: number;
}

const ORG_VAULT_STATUSES = new Set([
  "active",
  "pending_validation",
  "completed",
  "failed",
  "cancelled",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function invalidResponseError(endpoint: string, issues: string[]): ApiError {
  return new ApiError(`Invalid API response from ${endpoint}`, 502, issues);
}

function orgPath(orgId: string, suffix: string): string {
  if (!isNonEmptyString(orgId)) {
    throw new ApiError("Organization id is required.", 400);
  }
  return `/organizations/${encodeURIComponent(orgId.trim())}${suffix}`;
}

/** Deterministic query string for the org vaults endpoint. */
export function buildOrgVaultQuery(filter: OrgVaultFilter = {}): string {
  const parts: string[] = [];
  const status = typeof filter.status === "string" ? filter.status.trim() : "";
  if (status && ORG_VAULT_STATUSES.has(status)) {
    parts.push(`status=${encodeURIComponent(status)}`);
  }
  if (typeof filter.page === "number" && Number.isFinite(filter.page) && filter.page > 0) {
    parts.push(`page=${Math.floor(filter.page)}`);
  }
  if (
    typeof filter.pageSize === "number" &&
    Number.isFinite(filter.pageSize) &&
    filter.pageSize > 0
  ) {
    parts.push(`pageSize=${Math.floor(filter.pageSize)}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

function readPageTotal(raw: unknown): number | null {
  if (!isRecord(raw)) return null;
  const pagination = isRecord(raw.pagination) ? raw.pagination : {};
  for (const value of [
    pagination.total,
    pagination.totalItems,
    raw.total,
    raw.totalCount,
    raw.totalItems,
  ]) {
    const total = typeof value === "string" && value.trim() ? Number(value) : value;
    if (typeof total === "number" && Number.isFinite(total) && total >= 0) return total;
  }
  return null;
}

function readRowArray(raw: unknown): unknown[] | null {
  if (Array.isArray(raw)) return raw;
  if (!isRecord(raw)) return null;
  for (const candidate of [raw.items, raw.vaults, raw.data]) {
    if (Array.isArray(candidate)) return candidate;
  }
  return null;
}

/**
 * Parse one org-vaults response body into vaults + total.
 * Accepts `{ data: [...] }`, `{ data: { items, total } }` and bare arrays.
 * Invalid vault rows are dropped and logged.
 */
export function parseOrgVaultsPage(
  raw: unknown,
  filter: OrgVaultFilter = {},
  endpoint = "/organizations/:orgId/vaults",
): ParseResult<OrgVaultsPage> {
  const body = isRecord(raw) && isRecord(raw.data) ? raw.data : raw;
  const rows = readRowArray(body) ?? readRowArray(raw);
  if (!rows) {
    return { ok: false, issues: ["Expected a page of organization vaults."] };
  }

  const items: Vault[] = [];
  rows.forEach((item, index) => {
    const parsed = parseApiVault(item);
    if (!parsed.ok) {
      logger.warn("Dropping invalid organization vault from API response", {
        endpoint,
        index,
        issues: parsed.issues,
      });
      return;
    }
    items.push(toVault(parsed.value));
  });

  const total =
    readPageTotal(body) ?? readPageTotal(raw) ?? readPageTotal(isRecord(raw) ? raw.data : undefined);
  if (total !== null) return { ok: true, value: { items, total } };

  const pageSize = filter.pageSize ?? Math.max(1, rows.length);
  const page = filter.page ?? 1;
  const offset = (page - 1) * pageSize;
  return { ok: true, value: { items, total: offset + items.length } };
}

/** Parse one member object. Accepts `userId` or `id` as the member identifier. */
export function parseOrgMember(raw: unknown): ParseResult<OrgMember> {
  if (!isRecord(raw)) {
    return { ok: false, issues: ["Organization member must be an object."] };
  }
  const issues: string[] = [];
  const rawId = raw.userId ?? raw.id;
  if (!isNonEmptyString(rawId)) {
    issues.push("Organization member userId must be a non-empty string.");
  }

  const rawRole = typeof raw.role === "string" ? raw.role.trim().toLowerCase() : "";
  if (!ORG_ROLES.includes(rawRole as OrgRole)) {
    issues.push("Organization member role must be owner, admin or member.");
  }

  for (const field of ["email", "name"] as const) {
    if (raw[field] !== undefined && raw[field] !== null && typeof raw[field] !== "string") {
      issues.push(`Organization member ${field} must be a string when present.`);
    }
  }
  const rawWallet = raw.walletAddress ?? raw.wallet_address ?? raw.address;
  if (rawWallet !== undefined && rawWallet !== null && typeof rawWallet !== "string") {
    issues.push("Organization member walletAddress must be a string when present.");
  }

  if (issues.length > 0) return { ok: false, issues };

  const email = typeof raw.email === "string" && raw.email.trim() ? raw.email.trim() : undefined;
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : undefined;
  const walletAddress =
    typeof rawWallet === "string" && rawWallet.trim() ? rawWallet.trim() : undefined;

  return {
    ok: true,
    value: {
      userId: (rawId as string).trim(),
      role: rawRole as OrgRole,
      ...(email ? { email } : {}),
      ...(name ? { name } : {}),
      ...(walletAddress ? { walletAddress } : {}),
    },
  };
}

/** Parse a members list response (`{ data: [...] }` or a bare array). */
export function parseOrgMembers(raw: unknown): ParseResult<OrgMember[]> {
  const rows = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.data)
      ? raw.data
      : null;
  if (!rows) {
    return { ok: false, issues: ["Expected an array of organization members."] };
  }

  const issues: string[] = [];
  const members: OrgMember[] = [];
  rows.forEach((item, index) => {
    const parsed = parseOrgMember(item);
    if (!parsed.ok) {
      issues.push(...parsed.issues.map((issue) => `members[${index}]: ${issue}`));
      return;
    }
    members.push(parsed.value);
  });
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: members };
}

function requireApi(): void {
  if (!isApiEnabled()) throw new ApiError("API not configured", 0);
}

export async function apiListOrgVaults(
  orgId: string,
  filter: OrgVaultFilter = {},
  signal?: AbortSignal,
): Promise<OrgVaultsPage> {
  requireApi();
  const endpoint = `${orgPath(orgId, "/vaults")}${buildOrgVaultQuery(filter)}`;
  const raw = await apiRequest<unknown>(endpoint, {
    responseMode: "body",
    ...(signal ? { signal } : {}),
  });
  const parsed = parseOrgVaultsPage(raw, filter, endpoint);
  if (!parsed.ok) throw invalidResponseError(endpoint, parsed.issues);
  return parsed.value;
}

export async function apiListOrgMembers(
  orgId: string,
  signal?: AbortSignal,
): Promise<OrgMember[]> {
  requireApi();
  const endpoint = orgPath(orgId, "/members");
  const raw = await apiRequest<unknown>(endpoint, {
    responseMode: "body",
    ...(signal ? { signal } : {}),
  });
  const parsed = parseOrgMembers(raw);
  if (!parsed.ok) throw invalidResponseError(endpoint, parsed.issues);
  return parsed.value;
}

export interface AddOrgMemberInput {
  email: string;
  role: Exclude<OrgRole, "owner">;
}

export async function apiAddOrgMember(
  orgId: string,
  input: AddOrgMemberInput,
): Promise<OrgMember> {
  requireApi();
  const endpoint = orgPath(orgId, "/members");
  const raw = await apiRequest<unknown>(endpoint, {
    method: "POST",
    responseMode: "body",
    body: JSON.stringify({ email: input.email.trim(), role: input.role }),
  });
  const candidate = isRecord(raw) && raw.data !== undefined ? raw.data : raw;
  const parsed = parseOrgMember(candidate);
  if (!parsed.ok) throw invalidResponseError(endpoint, parsed.issues);
  return parsed.value;
}

export async function apiInviteOrgMember(
  orgId: string,
  input: AddOrgMemberInput,
): Promise<void> {
  requireApi();
  const endpoint = orgPath(orgId, "/invitations");
  await apiRequest<unknown>(endpoint, {
    method: "POST",
    body: JSON.stringify({ email: input.email.trim(), role: input.role }),
  });
}

export async function apiUpdateOrgMemberRole(
  orgId: string,
  userId: string,
  role: OrgRole,
): Promise<OrgMember> {
  requireApi();
  if (!isNonEmptyString(userId)) {
    throw new ApiError("Member id is required.", 400);
  }
  const endpoint = orgPath(orgId, `/members/${encodeURIComponent(userId.trim())}/role`);
  const raw = await apiRequest<unknown>(endpoint, {
    method: "PATCH",
    responseMode: "body",
    body: JSON.stringify({ role }),
  });
  const candidate = isRecord(raw) && raw.data !== undefined ? raw.data : raw;
  const parsed = parseOrgMember(candidate);
  if (!parsed.ok) throw invalidResponseError(endpoint, parsed.issues);
  return parsed.value;
}

export async function apiRemoveOrgMember(orgId: string, userId: string): Promise<void> {
  requireApi();
  if (!isNonEmptyString(userId)) {
    throw new ApiError("Member id is required.", 400);
  }
  const endpoint = orgPath(orgId, `/members/${encodeURIComponent(userId.trim())}`);
  await apiRequest<unknown>(endpoint, { method: "DELETE" });
}
