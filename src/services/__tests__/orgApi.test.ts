import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  apiAddOrgMember,
  apiInviteOrgMember,
  apiListOrgMembers,
  apiListOrgVaults,
  apiRemoveOrgMember,
  apiUpdateOrgMemberRole,
  buildOrgVaultQuery,
  parseOrgMember,
  parseOrgMembers,
  parseOrgVaultsPage,
} from "../orgApi";

const validApiVault = {
  id: "v1",
  name: "Org Vault",
  creator: "GCREATOR",
  amount: "100",
  status: "active",
  startDate: "2026-01-01T00:00:00.000Z",
  endDate: "2026-12-31T00:00:00.000Z",
  verifier: "GVERIFIER",
  successDestination: "GSUCCESS",
  failureDestination: "GFAILURE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  milestones: [],
};

describe("orgApi parsers", () => {
  it("builds a deterministic org vault query and ignores unknown statuses", () => {
    expect(buildOrgVaultQuery({ status: "active", page: 2, pageSize: 9 })).toBe(
      "?status=active&page=2&pageSize=9",
    );
    expect(buildOrgVaultQuery({ status: "not-a-status", page: 0, pageSize: -1 })).toBe("");
  });

  it("parses an org vaults page with total and drops invalid rows", () => {
    const parsed = parseOrgVaultsPage(
      {
        data: [validApiVault, { ...validApiVault, id: "", creator: "" }],
        pagination: { total: 12 },
      },
      { page: 1, pageSize: 9 },
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.items).toHaveLength(1);
      expect(parsed.value.items[0].id).toBe("v1");
      expect(parsed.value.total).toBe(12);
    }
  });

  it("accepts a nested data page and a bare array", () => {
    const nested = parseOrgVaultsPage({
      data: { items: [validApiVault], total: 3 },
    });
    expect(nested.ok).toBe(true);
    if (nested.ok) expect(nested.value.total).toBe(3);

    const bare = parseOrgVaultsPage([validApiVault], { page: 2, pageSize: 5 });
    expect(bare.ok).toBe(true);
    if (bare.ok) expect(bare.value.total).toBe(6);

    expect(parseOrgVaultsPage({ nope: true }).ok).toBe(false);
  });

  it("parses a member using id and snake_case wallet address", () => {
    const parsed = parseOrgMember({
      id: "u1",
      email: "a@b.com",
      role: "ADMIN",
      wallet_address: "GADDR",
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value).toEqual({
        userId: "u1",
        role: "admin",
        email: "a@b.com",
        walletAddress: "GADDR",
      });
    }
  });

  it("rejects malformed members and lists", () => {
    expect(parseOrgMember({ role: "owner" }).ok).toBe(false);
    expect(parseOrgMember({ userId: "u1", role: "superadmin" }).ok).toBe(false);
    expect(parseOrgMembers({ data: "nope" }).ok).toBe(false);
    expect(parseOrgMembers([{ userId: "u1", role: "owner" }]).ok).toBe(true);
  });
});

describe("orgApi client", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.stubEnv("VITE_API", "https://api.example.com");
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("fetches org vaults with encoded org id and pagination", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ data: [validApiVault], pagination: { total: 1 } }),
        { status: 200 },
      ),
    );
    globalThis.fetch = fetchMock;

    const page = await apiListOrgVaults("org/1", { status: "active", page: 2, pageSize: 9 });
    expect(page.total).toBe(1);
    expect(page.items[0].id).toBe("v1");
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toBe(
      "https://api.example.com/organizations/org%2F1/vaults?status=active&page=2&pageSize=9",
    );
  });

  it("lists members and sends member mutations to the right endpoints", async () => {
    const member = { userId: "u1", role: "member", email: "a@b.com" };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [member] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: member }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { ok: true } }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { ...member, role: "admin" } }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { ok: true } }), { status: 200 }));
    globalThis.fetch = fetchMock;

    const list = await apiListOrgMembers("org-1");
    expect(list).toHaveLength(1);

    const added = await apiAddOrgMember("org-1", { email: "a@b.com", role: "member" });
    expect(added.userId).toBe("u1");

    await apiInviteOrgMember("org-1", { email: "new@b.com", role: "admin" });
    const updated = await apiUpdateOrgMemberRole("org-1", "u1", "admin");
    expect(updated.role).toBe("admin");
    await apiRemoveOrgMember("org-1", "u1");

    const calls = fetchMock.mock.calls.map((call) => {
      const [url, init] = call as [string, RequestInit];
      return { url, method: init?.method, body: init?.body };
    });
    expect(calls[0].url).toBe("https://api.example.com/organizations/org-1/members");
    expect(calls[1]).toMatchObject({
      url: "https://api.example.com/organizations/org-1/members",
      method: "POST",
      body: JSON.stringify({ email: "a@b.com", role: "member" }),
    });
    expect(calls[2]).toMatchObject({
      url: "https://api.example.com/organizations/org-1/invitations",
      method: "POST",
      body: JSON.stringify({ email: "new@b.com", role: "admin" }),
    });
    expect(calls[3]).toMatchObject({
      url: "https://api.example.com/organizations/org-1/members/u1/role",
      method: "PATCH",
      body: JSON.stringify({ role: "admin" }),
    });
    expect(calls[4]).toMatchObject({
      url: "https://api.example.com/organizations/org-1/members/u1",
      method: "DELETE",
    });
  });

  it("throws an ApiError for an invalid members payload", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ data: "bad" }), { status: 200 }),
    );
    await expect(apiListOrgMembers("org-1")).rejects.toMatchObject({ status: 502 });
  });
});
