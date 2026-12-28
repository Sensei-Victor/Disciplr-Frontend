/**
 * useVaultDetail.ts
 *
 * Loads and validates a single vault through the Promise-based service seam.
 * Every value that crosses the trust boundary (the route id and the server
 * response) is validated here before the page renders vault state or offers
 * sensitive actions. Backed by `useCachedQuery` on the `vault:<id>` cache key,
 * so invalidations (`invalidateVaultCaches`) and focus revalidation refresh
 * mounted views automatically.
 *
 * The vault's event timeline is fetched alongside the vault on its own cache
 * key (`vault:timeline:<id>`). A failed, disabled or empty timeline read never
 * affects the vault view: consumers receive `timelineSource: "derived"` and
 * render the locally derived lifecycle stages instead.
 *
 * Statuses:
 * - loading: fetch in flight
 * - invalid-id: the route parameter is not a usable vault id (hostile input)
 * - not-found: no vault exists for a well-formed id
 * - malformed: the fetched response failed structural validation — the UI
 *   refuses to render unverified vault data
 * - error: the service rejected while fetching
 * - ready: a fully validated vault
 */

import { useCallback } from "react";
import { getVault, getVaultTimeline, vaultTimelineCacheKey } from "../services/vaultService";
import type { ApiTimelineEvent } from "../services/api";
import {
  isValidVaultRouteId,
  validateVaultResponse,
} from "../utils/vaultState";
import type { Vault } from "../types/vault";
import { useCachedQuery } from "./useCachedQuery";

export type VaultDetailView =
  | { status: "loading" }
  | { status: "invalid-id"; id: string }
  | { status: "not-found"; id: string }
  | { status: "malformed"; id: string; issues: string[] }
  | { status: "error"; id: string }
  | { status: "ready"; id: string; vault: Vault };

/**
 * Where the rendered timeline comes from:
 * - "loading": the API timeline read is still in flight
 * - "api": authoritative server events are available
 * - "derived": no server events (offline, demo, empty, or a failed read) —
 *   the card falls back to locally derived lifecycle stages
 */
export type VaultTimelineSource = "loading" | "api" | "derived";

export interface UseVaultDetailResult {
  view: VaultDetailView;
  retry: () => void;
  /** Server timeline events, or null when the derived fallback must be used. */
  timeline: ApiTimelineEvent[] | null;
  timelineSource: VaultTimelineSource;
}

type FetchedVault =
  | { kind: "found"; vault: Vault }
  | { kind: "not-found" }
  | { kind: "malformed"; issues: string[] };

export function useVaultDetail(id: string | undefined): UseVaultDetailResult {
  const valid = isValidVaultRouteId(id);

  const fetcher = useCallback(async (): Promise<FetchedVault> => {
    // Only called when enabled (valid id); guard keeps the narrowing honest.
    if (!id) return { kind: "not-found" };
    const raw = await getVault(id);
    if (raw === undefined) {
      return { kind: "not-found" };
    }
    const result = validateVaultResponse(raw);
    if (!result.ok) {
      return { kind: "malformed", issues: result.issues };
    }
    return { kind: "found", vault: result.vault };
  }, [id]);

  // The timeline read must never block the vault view: it resolves to null in
  // offline/demo mode and its failures surface only as the derived fallback.
  const timelineFetcher = useCallback(async (): Promise<ApiTimelineEvent[] | null> => {
    if (!id) return null;
    try {
      return await getVaultTimeline(id);
    } catch {
      return null;
    }
  }, [id]);

  const { data, error, status, refetch } = useCachedQuery<FetchedVault>(
    valid ? `vault:${id}` : null,
    fetcher,
    { enabled: valid },
  );

  const {
    data: timelineData,
    status: timelineStatus,
    refetch: refetchTimeline,
  } = useCachedQuery<ApiTimelineEvent[] | null>(
    valid && id ? vaultTimelineCacheKey(id) : null,
    timelineFetcher,
    { enabled: valid },
  );

  const refetchVault = useCallback(() => {
    void refetch();
  }, [refetch]);

  const retry = useCallback(() => {
    void refetchVault();
    void refetchTimeline();
  }, [refetchVault, refetchTimeline]);

  if (!valid) {
    return {
      view: { status: "invalid-id", id: id ?? "" },
      retry,
      timeline: null,
      timelineSource: "derived",
    };
  }

  const vaultId = id as string;
  const hasServerTimeline =
    timelineStatus === "success" && Array.isArray(timelineData) && timelineData.length > 0;
  const timeline = hasServerTimeline ? (timelineData as ApiTimelineEvent[]) : null;
  const timelineSource: VaultTimelineSource = hasServerTimeline
    ? "api"
    : timelineStatus === "pending"
      ? "loading"
      : "derived";

  if (data?.kind === "found") {
    return {
      view: { status: "ready", id: vaultId, vault: data.vault },
      retry,
      timeline,
      timelineSource,
    };
  }
  if (data?.kind === "not-found") {
    return { view: { status: "not-found", id: vaultId }, retry, timeline, timelineSource };
  }
  if (data?.kind === "malformed") {
    return {
      view: { status: "malformed", id: vaultId, issues: data.issues },
      retry,
      timeline,
      timelineSource,
    };
  }
  if (error && status === "error") {
    return { view: { status: "error", id: vaultId }, retry, timeline, timelineSource };
  }
  return { view: { status: "loading" }, retry, timeline, timelineSource };
}
