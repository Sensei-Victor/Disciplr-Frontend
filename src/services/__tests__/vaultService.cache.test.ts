import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MASTER_VAULTS } from "../../fixtures/vaults";
import { clearCache } from "../queryCache";
import {
  activityCacheKey,
  getVaultTimeline,
  invalidateVaultCaches,
  listVaults,
  getVault,
  getTransactions,
  listAllActivity,
  createVault,
  vaultTimelineCacheKey,
} from "../vaultService";
import {
  __resetSessionForTests,
  __setSessionForTests,
} from "../../Zustand/sessionBoundary";
import { setDemoMode } from "../demoMode";
import * as api from "../api";

// The service is mock-backed, so "network requests" are reads of MASTER_VAULTS.
// Count them by spying on Object.values (used by listVaults' fetcher).
describe("vaultService caching", () => {
  let reads: ReturnType<typeof vi.spyOn>;

  const countVaultFetches = () =>
    reads.mock.calls.filter((c) => c[0] === MASTER_VAULTS).length;

  beforeEach(() => {
    vi.useFakeTimers();
    clearCache();
    reads = vi.spyOn(Object, "values");
  });
  afterEach(() => {
    reads.mockRestore();
    vi.useRealTimers();
    __resetSessionForTests();
  });

  it("Dashboard -> Vaults -> Transactions -> Dashboard fetches vaults once", async () => {
    await listVaults();
    await listVaults();
    await listAllActivity();
    await listVaults();
    expect(countVaultFetches()).toBe(1);
  });

  it("dedupes concurrent listVaults calls", async () => {
    const [a, b] = await Promise.all([listVaults(), listVaults()]);
    expect(a).toBe(b);
    expect(countVaultFetches()).toBe(1);
  });

  it("createVault invalidates lists and the new vault shows up", async () => {
    const before = (await listVaults()).length;
    const created = await createVault({
      name: "Cache test",
      amount: 1,
      currency: "USDC",
      deadline: "2030-01-01",
      creatorAddress: "G1",
      successAddress: "G2",
      failureAddress: "G3",
      milestones: [],
    });
    const after = await listVaults();
    expect(countVaultFetches()).toBe(2);
    expect(after.length).toBe(before + 1);
    expect(after.some((v) => v.id === created.id)).toBe(true);
    delete MASTER_VAULTS[created.id];
  });

  it("getTransactions reuses the cached vault", async () => {
    const id = Object.keys(MASTER_VAULTS)[0];
    reads.mockClear();
    const v = await getVault(id);
    expect(await getTransactions(id)).toBe(v?.transactions);
  });

  it("returns [] / undefined for unknown or hostile ids", async () => {
    expect(await getVault("__proto__x")).toBeUndefined();
    expect(await getTransactions("nope")).toEqual([]);
  });

  it("includes network in activity cache key and refetches when switching networks", async () => {    vi.stubEnv("VITE_API", "https://api.test");
    const activitySpy = vi.spyOn(api, "apiListActivity").mockResolvedValue([]);

    __setSessionForTests({
      address: "GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ",
      network: "TESTNET",
    });
    expect(activityCacheKey()).toBe("activity:testnet");
    await listAllActivity();
    await listAllActivity();
    expect(activitySpy).toHaveBeenCalledTimes(1);

    __setSessionForTests({
      address: "GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ",
      network: "PUBLIC",
    });
    expect(activityCacheKey()).toBe("activity:mainnet");
    await listAllActivity();
    expect(activitySpy).toHaveBeenCalledTimes(2);

    activitySpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it("getVaultTimeline returns null offline/demo and never hits the API reader", async () => {
    const timelineSpy = vi.spyOn(api, "apiGetVaultTimeline").mockResolvedValue([]);

    // Offline (no VITE_API): null without touching the API reader.
    expect(await getVaultTimeline("1")).toBeNull();
    expect(await getVaultTimeline("__proto__")).toBeNull();
    expect(timelineSpy).not.toHaveBeenCalled();

    // API enabled but demo mode active: still null, still no reader call.
    vi.stubEnv("VITE_API", "https://api.test");
    setDemoMode(true);
    expect(await getVaultTimeline("1")).toBeNull();
    expect(timelineSpy).not.toHaveBeenCalled();
    setDemoMode(false);
    vi.unstubAllEnvs();
    timelineSpy.mockRestore();
  });

  it("getVaultTimeline is cached per vault id and invalidated by invalidateVaultCaches", async () => {
    vi.stubEnv("VITE_API", "https://api.test");
    const events = [
      {
        id: "create@2026-10-01T00:00:00.000Z",
        kind: "audit" as const,
        eventType: "vault.created",
        label: "create" as const,
        timestamp: "2026-10-01T00:00:00.000Z",
        actor: null,
        txHash: null,
        amount: null,
      },
    ];
    const timelineSpy = vi
      .spyOn(api, "apiGetVaultTimeline")
      .mockResolvedValue(events);

    expect(vaultTimelineCacheKey("vault-9")).toBe("vault:timeline:vault-9");

    await getVaultTimeline("vault-9");
    await getVaultTimeline("vault-9");
    // Same id twice: one reader call (cache hit), and the cached array is reused.
    expect(timelineSpy).toHaveBeenCalledTimes(1);
    await expect(getVaultTimeline("vault-9")).resolves.toBe(events);

    // A different id misses the cache.
    await getVaultTimeline("vault-10");
    expect(timelineSpy).toHaveBeenCalledTimes(2);

    // Invalidation drops only the timeline entry it is scoped to.
    invalidateVaultCaches("vault-9");
    await getVaultTimeline("vault-9");
    expect(timelineSpy).toHaveBeenCalledTimes(3);
    await getVaultTimeline("vault-10");
    expect(timelineSpy).toHaveBeenCalledTimes(3);

    timelineSpy.mockRestore();
    vi.unstubAllEnvs();
  });
});
