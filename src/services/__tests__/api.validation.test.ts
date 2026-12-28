import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  FALLBACK_ACTIVITY_TYPE,
  apiGetVault,
  apiGetVaultTimeline,
  apiGetOrgAnalytics,
  apiGetOrgRisk,
  apiListActivity,
  apiListTransactionsPage,
  apiListVaults,
  apiStats,
  normalizeTimelineEventType,
  parseApiActivity,
  parseApiMilestone,
  parseApiTimelineEvent,
  parseApiOrgAnalytics,
  parseApiOrgRiskAnalytics,
  parseApiTransactionsPage,
  parseApiStats,
  parseApiVault,
  toVault,
  type ApiVault,
} from "../api";
import { logger } from "../../utils/logger";

function makeRawVault(overrides: Record<string, unknown> = {}) {
  return {
    id: "vault-1",
    name: "Valid Vault",
    creator: "GCREATOR",
    amount: "250.5",
    status: "active",
    startDate: "2026-10-01T00:00:00.000Z",
    endDate: "2026-12-01T00:00:00.000Z",
    verifier: "GVERIFIER",
    successDestination: "GSUCCESS",
    failureDestination: "GFAILURE",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    milestones: [
      {
        id: "m-1",
        title: "Milestone 1",
        amount: "250.5",
        dueDate: "2026-11-01T00:00:00.000Z",
        status: "pending",
      },
    ],
    ...overrides,
  };
}

function makeRawActivity(overrides: Record<string, unknown> = {}) {
  return {
    id: "act-1",
    type: "create",
    vaultId: "vault-1",
    amount: "100",
    status: "confirmed",
    hash: "abc123456789",
    memo: "Initial deposit",
    createdAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeRawStats(overrides: Record<string, unknown> = {}) {
  return {
    totalVaults: 5,
    active: 2,
    completed: 2,
    failed: 1,
    totalLocked: 1000,
    totalReleased: 500,
    totalRedirected: 250,
    successRate: 66.7,
    ...overrides,
  };
}

function apiResponse(data: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ data }),
  } as Response;
}

describe("api.ts runtime validation guards", () => {
  it("parseApiVault accepts a valid vault and treats missing milestones as []", () => {
    const raw = makeRawVault();
    delete (raw as Record<string, unknown>).milestones;

    const result = parseApiVault(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.milestones).toEqual([]);
    }
  });

  it("parseApiVault rejects non-numeric amount with issues", () => {
    const result = parseApiVault(makeRawVault({ amount: "abc" }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.length).toBeGreaterThan(0);
    }
  });

  it("parseApiMilestone rejects malformed milestone objects", () => {
    expect(parseApiMilestone(null).ok).toBe(false);
    expect(parseApiMilestone({ id: "m1", title: "T", amount: "bad", dueDate: "", status: "pending" }).ok).toBe(false);
  });

  it("parseApiActivity accepts unknown type strings for fallback mapping and rejects NaN amounts", () => {
    expect(parseApiActivity(makeRawActivity({ type: "weird" })).ok).toBe(true);
    expect(parseApiActivity(makeRawActivity({ amount: "not-a-number" })).ok).toBe(false);
    const withFee = parseApiActivity(makeRawActivity({ amount: "0.1234567", fee: "0.0000001" }));
    expect(withFee.ok && withFee.value.amount).toBe("0.1234567");
    expect(withFee.ok && withFee.value.fee).toBe("0.0000001");
  });

  it("normalizeTimelineEventType buckets known discriminators and unknown strings to 'unknown'", () => {
    expect(normalizeTimelineEventType("create")).toBe("create");
    expect(normalizeTimelineEventType("vault.created")).toBe("create");
    expect(normalizeTimelineEventType("vault.updated")).toBe("update");
    expect(normalizeTimelineEventType("vault.cancelled")).toBe("cancel");
    expect(normalizeTimelineEventType("release")).toBe("release");
    // Unknown-but-well-formed types stay renderable with a neutral label.
    expect(normalizeTimelineEventType("stake")).toBe("unknown");
    expect(normalizeTimelineEventType("vault.disputed")).toBe("unknown");
    // Missing or non-string discriminators are parse issues, not 'unknown'.
    expect(normalizeTimelineEventType(undefined)).toBeNull();
    expect(normalizeTimelineEventType("   ")).toBeNull();
  });

  it("parseApiTimelineEvent accepts transaction rows and audit rows with metadata actors", () => {
    const txRow = parseApiTimelineEvent({
      timestamp: "2026-10-02T00:00:00.000Z",
      data: {
        type: "validate",
        tx_hash: "abc123",
        amount: "250.5",
        from_account: "GFROM",
        to_account: "GTO",
      },
    });
    expect(txRow.ok).toBe(true);
    if (txRow.ok) {
      expect(txRow.value).toMatchObject({
        kind: "transaction",
        eventType: "validate",
        label: "validate",
        timestamp: "2026-10-02T00:00:00.000Z",
        actor: "GFROM",
        txHash: "abc123",
        amount: "250.5",
      });
      expect(txRow.value.id).toContain("validate@2026-10-02");
    }

    const auditRow = parseApiTimelineEvent({
      timestamp: "2026-10-01T00:00:00.000Z",
      data: {
        action: "vault.created",
        actor_user_id: "user-1",
        creator: "GCREATOR",
        amount: "1000",
      },
    });
    expect(auditRow.ok).toBe(true);
    if (auditRow.ok) {
      expect(auditRow.value.kind).toBe("audit");
      expect(auditRow.value.label).toBe("create");
      expect(auditRow.value.actor).toBe("GCREATOR");
      expect(auditRow.value.txHash).toBeNull();
    }
  });

  it("parseApiTimelineEvent accepts unknown event types with a neutral label and drops malformed rows", () => {
    const unknownType = parseApiTimelineEvent({
      timestamp: "2026-10-03T00:00:00.000Z",
      data: { type: "stake", tx_hash: "h" },
    });
    expect(unknownType.ok).toBe(true);
    if (unknownType.ok) expect(unknownType.value.label).toBe("unknown");

    const unknownAction = parseApiTimelineEvent({
      timestamp: "2026-10-03T00:00:00.000Z",
      data: { action: "vault.disputed" },
    });
    expect(unknownAction.ok).toBe(true);
    if (unknownAction.ok) expect(unknownAction.value.label).toBe("unknown");

    // Missing / unparsable timestamp (the event's createdAt) is dropped.
    expect(parseApiTimelineEvent({ data: { type: "create" } }).ok).toBe(false);
    expect(parseApiTimelineEvent({ timestamp: "not-a-date", data: { type: "create" } }).ok).toBe(false);
    // No action and no type is unusable.
    expect(parseApiTimelineEvent({ timestamp: "2026-10-03T00:00:00.000Z", data: {} }).ok).toBe(false);
    // Non-object payloads are unusable.
    expect(parseApiTimelineEvent(null).ok).toBe(false);
    expect(parseApiTimelineEvent("nope").ok).toBe(false);
    // NaN amounts and non-string hashes are reported, not coerced.
    expect(parseApiTimelineEvent({
      timestamp: "2026-10-03T00:00:00.000Z",
      data: { type: "release", amount: "NaN-ish", tx_hash: 7 },
    }).ok).toBe(false);
  });

  it("parseApiStats validates numeric fields and nullable successRate", () => {
    expect(parseApiStats(makeRawStats()).ok).toBe(true);
    expect(parseApiStats(makeRawStats({ successRate: null })).ok).toBe(true);
    expect(parseApiStats(makeRawStats({ totalVaults: "5" })).ok).toBe(false);
  });

  it("parses organization analytics ratios and rejects invalid percentages", () => {
    const raw = {
      orgId: "org-1",
      analytics: {
        totalCapital: "1200.5",
        successRate: 0.75,
        activeVaults: 1,
        completedVaults: 3,
        failedVaults: 1,
      },
      teamPerformance: [
        { creator: "GCREATOR", vaultCount: 2, totalAmount: "500", successRate: 0.5 },
      ],
      generatedAt: "2026-12-23T00:00:00.000Z",
    };

    expect(parseApiOrgAnalytics(raw).ok).toBe(true);
    expect(parseApiOrgAnalytics({
      ...raw,
      analytics: { ...raw.analytics, successRate: 75 },
    }).ok).toBe(false);
  });

  it("parses organization risk analytics", () => {
    expect(parseApiOrgRiskAnalytics({
      orgId: "org-1",
      generatedAt: "2026-12-23T00:00:00.000Z",
      range: { startDate: "2026-11-23T00:00:00.000Z", endDate: "2026-12-23T00:00:00.000Z" },
      analytics: {
        totalVaults: 5,
        activeVaults: 1,
        resolvedVaults: 4,
        slashedVaults: 1,
        slashRate: 0.25,
        capitalAtRisk: "500",
      },
    }).ok).toBe(true);
  });
});

describe("toVault safety", () => {
  it("never throws when milestones is missing and yields milestones: []", () => {
    const raw = makeRawVault() as unknown as ApiVault;
    delete (raw as unknown as Record<string, unknown>).milestones;

    const vault = toVault(raw);
    expect(vault.milestones).toEqual([]);
  });

  it("never emits NaN amounts and maps unknown activity types to fallback", () => {
    const raw = makeRawVault({
      amount: "abc",
      activity: [makeRawActivity({ type: "weird", amount: "xyz" })],
    }) as unknown as ApiVault;

    const vault = toVault(raw);
    expect(Number.isNaN(vault.amount)).toBe(false);
    expect(vault.amount).toBe(0);
    expect(vault.transactions[0].type).toBe(FALLBACK_ACTIVITY_TYPE);
    expect(Number.isNaN(vault.transactions[0].amount)).toBe(false);
    expect(vault.transactions[0].amount).toBe(0);
  });
});

describe("API readers runtime validation", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv("VITE_API", "https://api.example.test/api");
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("apiListVaults drops vault with amount: 'abc' while keeping a valid neighbour and logging via logger", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValue(
      apiResponse([
        makeRawVault({ id: "bad-vault", amount: "abc" }),
        makeRawVault({ id: "good-vault", amount: "500" }),
      ]),
    );

    const vaults = await apiListVaults();
    expect(vaults.map((v) => v.id)).toEqual(["good-vault"]);
    expect(vaults[0].amount).toBe(500);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it("apiListVaults rejects { data: 'oops' } with ApiError (status 502)", async () => {
    fetchMock.mockResolvedValue(apiResponse("oops"));

    await expect(apiListVaults()).rejects.toMatchObject({
      name: "ApiError",
      status: 502,
    });
  });

  it("apiGetVault rejects { data: 'oops' } with ApiError (status 502)", async () => {
    fetchMock.mockResolvedValue(apiResponse("oops"));

    await expect(apiGetVault("vault-1")).rejects.toBeInstanceOf(ApiError);
    await expect(apiGetVault("vault-1")).rejects.toMatchObject({ status: 502 });
  });

  it("apiGetVaultTimeline drops malformed events (warn carries index + issue codes only), sorts ascending and requests the timeline route", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const bodyResponse = (body: unknown) =>
      ({ ok: true, status: 200, json: async () => body }) as Response;
    fetchMock.mockResolvedValueOnce(bodyResponse({
      timeline: [
        // Valid transaction row (later timestamp: must sort after the audit row).
        {
          timestamp: "2026-10-03T00:00:00.000Z",
          data: { type: "validate", tx_hash: "hash2", from_account: "GFROM" },
        },
        // Malformed: no timestamp (missing createdAt) and no discriminator.
        { data: { amount: "1" } },
        // Valid audit row (earliest timestamp).
        {
          timestamp: "2026-10-01T00:00:00.000Z",
          data: { action: "vault.created", creator: "GCREATOR" },
        },
        // Unknown-but-well-formed type: kept with a neutral label.
        {
          timestamp: "2026-10-02T00:00:00.000Z",
          data: { type: "stake", tx_hash: "hash1" },
        },
      ],
    }));

    const events = await apiGetVaultTimeline("vault-1");

    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.example.test/api/vaults/vault-1/timeline",
    );
    expect(events.map((e) => e.label)).toEqual(["create", "unknown", "validate"]);
    expect(events.map((e) => e.timestamp)).toEqual([
      "2026-10-01T00:00:00.000Z",
      "2026-10-02T00:00:00.000Z",
      "2026-10-03T00:00:00.000Z",
    ]);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const warnPayload = warnSpy.mock.calls[0][1] as Record<string, unknown>;
    expect(warnPayload.index).toBe(1);
    expect(Array.isArray(warnPayload.issues)).toBe(true);
    expect((warnPayload.issues as string[]).length).toBeGreaterThan(0);
    // The warning must not embed the raw event payload.
    expect(JSON.stringify(warnSpy.mock.calls[0][1])).not.toContain("amount");
  });

  it("apiGetVaultTimeline rejects a non-list timeline body with ApiError (status 502)", async () => {
    const bodyResponse = (body: unknown) =>
      ({ ok: true, status: 200, json: async () => body }) as Response;
    fetchMock.mockResolvedValueOnce(bodyResponse({ timeline: "oops" }));
    await expect(apiGetVaultTimeline("vault-1")).rejects.toMatchObject({
      name: "ApiError",
      status: 502,
    });

    fetchMock.mockResolvedValueOnce(bodyResponse({ data: { timeline: [] } }));
    await expect(apiGetVaultTimeline("vault-1")).resolves.toEqual([]);
  });

  it("parses cursor-paginated transactions and rejects malformed pagination", () => {
    const raw = {
      data: [{
        id: "tx-1",
        vault_id: "vault-1",
        type: "release",
        amount: "20.5",
        tx_hash: "hash",
        from_account: "GFROM",
        to_account: "GTO",
        memo: "release",
        created_at: "2026-12-23T00:00:00.000Z",
        stellar_timestamp: "2026-12-23T00:00:00.000Z",
        stellar_ledger: 123,
      }],
      pagination: { has_more: true, next_cursor: "cursor", count: 1 },
    };

    expect(parseApiTransactionsPage(raw)).toMatchObject({
      ok: true,
      value: {
        hasMore: true,
        nextCursor: "cursor",
        rows: [{ id: "tx-1", vaultId: "vault-1", amount: 20.5, status: "confirmed" }],
      },
    });
    expect(parseApiTransactionsPage({ ...raw, pagination: {} }).ok).toBe(false);
  });

  it("apiListActivity maps type: 'weird' to the documented fallback and rejects { data: 'oops' } with ApiError", async () => {
    const pageResponse = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
    const pagination = { has_more: false, next_cursor: null, count: 1 };
    fetchMock.mockResolvedValueOnce(pageResponse({
      data: [{ id: "act-weird", vault_id: "vault-1", type: "weird", amount: "100", created_at: "2026-12-23T00:00:00.000Z" }],
      pagination,
    }));

    const activities = await apiListActivity();
    expect(activities).toHaveLength(1);
    expect(activities[0].type).toBe(FALLBACK_ACTIVITY_TYPE);
    expect(activities[0].fee).toBeNull();
    expect(activities[0].amountExact).toBe("100");

    fetchMock.mockResolvedValueOnce(pageResponse({ data: "oops", pagination }));
    await expect(apiListActivity()).rejects.toMatchObject({
      name: "ApiError",
      status: 502,
    });
  });

  it("loads transaction pages with encoded filters and lists all pages without downloading vaults", async () => {
    const directResponse = (body: unknown) => ({
      ok: true,
      status: 200,
      json: async () => body,
    }) as Response;
    const transactionPage = {
      data: [{
        id: "tx-1",
        vault_id: "vault-1",
        type: "release",
        amount: "20.5",
        tx_hash: "hash",
        from_account: "GFROM",
        to_account: "GTO",
        memo: "release",
        created_at: "2026-12-23T00:00:00.000Z",
        stellar_timestamp: "2026-12-23T00:00:00.000Z",
        stellar_ledger: 123,
      }],
      pagination: { has_more: false, next_cursor: null, count: 1 },
    };
    fetchMock.mockResolvedValue(directResponse(transactionPage));

    const page = await apiListTransactionsPage(
      { type: "release", sort: "amount", dir: "asc" },
      { limit: 50, cursor: "cursor+/=" },
    );
    expect(page.rows[0]).toMatchObject({ type: "release", vault: "vault-1", amount: 20.5 });
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toContain("type=release");
    expect(url).toContain("sortBy=amount");
    expect(url).toContain("sortOrder=asc");
    expect(url).toContain("cursor=cursor%2B%2F%3D");

    fetchMock.mockClear();
    const activities = await apiListActivity();
    expect(activities).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0][0])).toContain("/transactions?");
  });

  it("apiStats rejects { data: 'oops' } with ApiError (status 502)", async () => {
    fetchMock.mockResolvedValue(apiResponse("oops"));

    await expect(apiStats()).rejects.toMatchObject({
      name: "ApiError",
      status: 502,
    });
  });

  it("reads direct organization analytics responses and applies risk date bounds", async () => {
    const directResponse = (data: unknown) => ({
      ok: true,
      status: 200,
      json: async () => data,
    }) as Response;
    fetchMock
      .mockResolvedValueOnce(directResponse({
        orgId: "org-1",
        analytics: { totalCapital: "1200", successRate: 1, activeVaults: 1, completedVaults: 1, failedVaults: 0 },
        teamPerformance: [],
        generatedAt: "2026-12-23T00:00:00.000Z",
      }))
      .mockResolvedValueOnce(directResponse({
        orgId: "org-1",
        generatedAt: "2026-12-23T00:00:00.000Z",
        range: { startDate: "2026-12-01T00:00:00.000Z", endDate: "2026-12-23T23:59:59.999Z" },
        analytics: { totalVaults: 1, activeVaults: 0, resolvedVaults: 1, slashedVaults: 0, slashRate: 0, capitalAtRisk: "0" },
      }));

    await expect(apiGetOrgAnalytics("org-1")).resolves.toMatchObject({ orgId: "org-1" });
    await expect(apiGetOrgRisk("org-1", {
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-23T23:59:59.999Z",
    })).resolves.toMatchObject({ orgId: "org-1" });

    expect(fetchMock.mock.calls[0][0]).toBe("https://api.example.test/api/organizations/org-1/analytics");
    expect(String(fetchMock.mock.calls[1][0])).toContain("startDate=2026-12-01T00%3A00%3A00.000Z");
    expect(String(fetchMock.mock.calls[1][0])).toContain("endDate=2026-12-23T23%3A59%3A59.999Z");
  });
});
