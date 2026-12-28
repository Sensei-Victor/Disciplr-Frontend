import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listTransactionsPage, type VaultActivityRecord } from "../../services/vaultService";
import { useTransactionsPage } from "../useTransactionsPage";

vi.mock("../../services/vaultService", () => ({
  listTransactionsPage: vi.fn(),
}));
vi.mock("../useOnRecovered", () => ({ useOnRecovered: vi.fn() }));

const mockListPage = vi.mocked(listTransactionsPage);

function row(id: string): VaultActivityRecord {
  return {
    id,
    type: "release",
    vault: "Vault",
    amount: 10,
    hash: "",
    from: "",
    to: "",
    timestamp: new Date("2026-12-23T00:00:00.000Z"),
    memo: "",
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

describe("useTransactionsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requests one server page and keeps its cursor for the next page", async () => {
    mockListPage
      .mockResolvedValueOnce({ rows: [row("tx-1")], nextCursor: "next+/=", hasMore: true })
      .mockResolvedValueOnce({ rows: [row("tx-2")], nextCursor: null, hasMore: false });
    const query = { type: "release" as const, sort: "amount" as const, dir: "asc" as const };
    const { result, rerender } = renderHook(
      ({ page, cursor }) => useTransactionsPage({ query, page, cursor, pageSize: 20, enabled: true }),
      { initialProps: { page: 1, cursor: undefined as string | undefined } },
    );

    await waitFor(() => expect(result.current.rows?.[0].id).toBe("tx-1"));
    expect(result.current.hasMore).toBe(true);

    rerender({ page: 2, cursor: result.current.nextCursor ?? undefined });
    await waitFor(() => expect(result.current.rows?.[0].id).toBe("tx-2"));
    expect(mockListPage.mock.calls[0][1]).toMatchObject({ limit: 20, cursor: undefined });
    expect(mockListPage.mock.calls[1][1]).toMatchObject({ limit: 20, cursor: "next+/=" });
  });

  it("aborts and ignores a stale response after the filter changes", async () => {
    const first = deferred<{ rows: VaultActivityRecord[]; nextCursor: string | null; hasMore: boolean }>();
    const second = deferred<{ rows: VaultActivityRecord[]; nextCursor: string | null; hasMore: boolean }>();
    mockListPage.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result, rerender } = renderHook(
      ({ type }) => useTransactionsPage({
        query: { type, sort: "timestamp", dir: "desc" },
        page: 1,
        pageSize: 20,
        enabled: true,
      }),
      { initialProps: { type: "release" as "release" | "create" } },
    );

    const staleSignal = mockListPage.mock.calls[0][1]?.signal;
    rerender({ type: "create" });
    expect(staleSignal?.aborted).toBe(true);

    await act(async () => {
      second.resolve({ rows: [row("new")], nextCursor: null, hasMore: false });
      await second.promise;
    });
    await act(async () => {
      first.resolve({ rows: [row("stale")], nextCursor: null, hasMore: false });
      await first.promise;
    });

    expect(result.current.rows?.map((item) => item.id)).toEqual(["new"]);
  });
});
