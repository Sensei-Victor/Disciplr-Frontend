// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useVaultDetail } from "../useVaultDetail";
import { clearCache } from "../../services/queryCache";
import { getVault, getVaultTimeline } from "../../services/vaultService";
import { MASTER_VAULTS } from "../../fixtures/vaults";
import type { ApiTimelineEvent } from "../../services/api";
import type { Vault } from "../../types/vault";

vi.mock("../../services/vaultService", () => ({
  getVault: vi.fn(),
  getVaultTimeline: vi.fn(),
  vaultTimelineCacheKey: (id: string) => `vault:timeline:${id}`,
}));

const mockGetVault = vi.mocked(getVault);
const mockGetVaultTimeline = vi.mocked(getVaultTimeline);

const validVault: Vault = MASTER_VAULTS["1"];

function makeTimelineEvent(
  overrides: Partial<ApiTimelineEvent> = {},
): ApiTimelineEvent {
  return {
    id: "create@2026-01-01T00:00:00.000Z",
    kind: "audit",
    eventType: "vault.created",
    label: "create",
    timestamp: "2026-01-01T00:00:00.000Z",
    actor: "GCREATOR",
    txHash: null,
    amount: null,
    ...overrides,
  };
}

describe("useVaultDetail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts in loading while the fetch is in flight", () => {
    mockGetVault.mockImplementation(() => new Promise<Vault | undefined>(() => {}));

    const { result } = renderHook(() => useVaultDetail("1"));

    expect(result.current.view.status).toBe("loading");
  });

  it("returns invalid-id for an undefined route id without calling getVault", () => {
    const { result } = renderHook(() => useVaultDetail(undefined));

    expect(result.current.view.status).toBe("invalid-id");
    expect(mockGetVault).not.toHaveBeenCalled();
  });

  it("returns invalid-id for a hostile '__proto__' id without calling getVault", async () => {
    const { result } = renderHook(() => useVaultDetail("__proto__"));

    await waitFor(() => expect(result.current.view.status).toBe("invalid-id"));
    expect(mockGetVault).not.toHaveBeenCalled();
  });

  it("returns not-found when getVault resolves undefined", async () => {
    mockGetVault.mockResolvedValue(undefined);

    const { result } = renderHook(() => useVaultDetail("missing"));

    await waitFor(() => expect(result.current.view.status).toBe("not-found"));
    expect(result.current.view).toEqual({ status: "not-found", id: "missing" });
  });

  it("returns malformed with issues when the response fails validation", async () => {
    mockGetVault.mockResolvedValue({ ...validVault, amount: -1 });

    const { result } = renderHook(() => useVaultDetail("1"));

    await waitFor(() => expect(result.current.view.status).toBe("malformed"));
    if (result.current.view.status !== "malformed") {
      throw new Error("expected malformed view");
    }
    expect(result.current.view.issues.length).toBeGreaterThan(0);
  });

  it("returns ready with the validated vault", async () => {
    mockGetVault.mockResolvedValue(validVault);

    const { result } = renderHook(() => useVaultDetail("1"));

    await waitFor(() => expect(result.current.view.status).toBe("ready"));
    if (result.current.view.status !== "ready") {
      throw new Error("expected ready view");
    }
    expect(result.current.view.vault).toEqual(validVault);
  });

  it("enters error on rejection and reaches ready after retry", async () => {
    mockGetVault
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce(validVault);

    const { result } = renderHook(() => useVaultDetail("1"));

    await waitFor(() => expect(result.current.view.status).toBe("error"));

    act(() => {
      result.current.retry();
    });

    expect(result.current.view.status).toBe("loading");

    await waitFor(() => expect(result.current.view.status).toBe("ready"));
    expect(mockGetVault).toHaveBeenCalledTimes(2);
  });

  it("does not update state when unmounted before the promise resolves", async () => {
    let resolveVault!: (vault: Vault | undefined) => void;
    mockGetVault.mockImplementation(
      () =>
        new Promise<Vault | undefined>((resolve) => {
          resolveVault = resolve;
        }),
    );
    mockGetVaultTimeline.mockResolvedValue(null);

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = renderHook(() => useVaultDetail("1"));

    unmount();

    await act(async () => {
      resolveVault(validVault);
      await Promise.resolve();
    });

    expect(mockGetVault).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("exposes the server timeline and api source when getVaultTimeline resolves events", async () => {
    mockGetVault.mockResolvedValue(validVault);
    mockGetVaultTimeline.mockResolvedValue([
      makeTimelineEvent(),
      makeTimelineEvent({
        id: "validate@2026-01-02T00:00:00.000Z",
        kind: "transaction",
        eventType: "validate",
        label: "validate",
        timestamp: "2026-01-02T00:00:00.000Z",
        txHash: "hash-1",
      }),
    ]);

    const { result } = renderHook(() => useVaultDetail("1"));

    await waitFor(() => expect(result.current.view.status).toBe("ready"));
    expect(result.current.timelineSource).toBe("api");
    expect(result.current.timeline).toHaveLength(2);
  });

  it("falls back to the derived timeline when getVaultTimeline resolves null (offline/demo)", async () => {
    mockGetVault.mockResolvedValue(validVault);
    mockGetVaultTimeline.mockResolvedValue(null);

    const { result } = renderHook(() => useVaultDetail("1"));

    await waitFor(() => expect(result.current.view.status).toBe("ready"));
    expect(result.current.timelineSource).toBe("derived");
    expect(result.current.timeline).toBeNull();
  });

  it("keeps the vault ready with a derived timeline when the timeline fetch rejects", async () => {
    mockGetVault.mockResolvedValue(validVault);
    mockGetVaultTimeline.mockRejectedValue(new Error("timeline down"));

    const { result } = renderHook(() => useVaultDetail("1"));

    await waitFor(() => expect(result.current.view.status).toBe("ready"));
    expect(result.current.timelineSource).toBe("derived");
    expect(result.current.timeline).toBeNull();
    if (result.current.view.status !== "ready") {
      throw new Error("expected ready view");
    }
    expect(result.current.view.vault).toEqual(validVault);
  });

  it("treats an empty server timeline as the derived fallback", async () => {
    mockGetVault.mockResolvedValue(validVault);
    mockGetVaultTimeline.mockResolvedValue([]);

    const { result } = renderHook(() => useVaultDetail("1"));

    await waitFor(() => expect(result.current.view.status).toBe("ready"));
    expect(result.current.timelineSource).toBe("derived");
    expect(result.current.timeline).toBeNull();
  });

  it("does not refetch the timeline on re-render or remount (cache hit)", async () => {
    mockGetVault.mockResolvedValue(validVault);
    mockGetVaultTimeline.mockResolvedValue([makeTimelineEvent()]);

    const first = renderHook(() => useVaultDetail("1"));
    await waitFor(() => expect(first.result.current.timelineSource).toBe("api"));

    // Re-render of the same mounted hook must not refetch.
    first.rerender();
    first.rerender();
    await act(async () => {
      await Promise.resolve();
    });

    first.unmount();

    // A fresh mount resolves from the query cache, not the service.
    const second = renderHook(() => useVaultDetail("1"));
    await waitFor(() => expect(second.result.current.timelineSource).toBe("api"));

    expect(mockGetVaultTimeline).toHaveBeenCalledTimes(1);
    second.unmount();
  });
});
