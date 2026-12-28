import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../services/api";
import { listTransactionsPage, type VaultActivityRecord } from "../services/vaultService";
import type { TransactionsApiQuery } from "../utils/transactionsQuery";
import { useOnRecovered } from "./useOnRecovered";

export interface TransactionsPageData {
  rows: VaultActivityRecord[];
  nextCursor: string | null;
  hasMore: boolean;
  total?: number;
}

interface PageState {
  key: string;
  page: number;
  data: TransactionsPageData | null;
  loading: boolean;
  error: string | null;
  invalidFilter: boolean;
}

export function useTransactionsPage({
  query,
  page,
  pageSize,
  cursor,
  enabled,
  scope,
}: {
  query: TransactionsApiQuery;
  page: number;
  pageSize: number;
  cursor?: string;
  enabled: boolean;
  /** Extra cache scope (the connected network): changing it refetches instead of reusing pages. */
  scope?: string;
}) {
  const apiQuery = useMemo<TransactionsApiQuery>(() => ({
    type: query.type,
    sort: query.sort,
    dir: query.dir,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    amountMin: query.amountMin,
    amountMax: query.amountMax,
    vaultId: query.vaultId,
  }), [
    query.type,
    query.sort,
    query.dir,
    query.dateFrom,
    query.dateTo,
    query.amountMin,
    query.amountMax,
    query.vaultId,
  ]);
  const queryKey = useMemo(
    () => JSON.stringify({ ...apiQuery, pageSize, scope }),
    [apiQuery, pageSize, scope],
  );
  const cursorHistory = useRef(new Map<string, Map<number, string | undefined>>());
  const pages = useRef(new Map<string, Map<number, TransactionsPageData>>());
  const [retryCount, setRetryCount] = useState(0);
  const [state, setState] = useState<PageState>({
    key: "",
    page: 0,
    data: null,
    loading: false,
    error: null,
    invalidFilter: false,
  });

  const retry = useCallback(() => setRetryCount((count) => count + 1), []);

  useEffect(() => {
    if (!enabled) {
      setState({ key: queryKey, page, data: null, loading: false, error: null, invalidFilter: false });
      return;
    }

    let history = cursorHistory.current.get(queryKey);
    if (!history) {
      history = new Map<number, string | undefined>([[1, undefined]]);
      cursorHistory.current.set(queryKey, history);
    }
    if (page === 1) history.set(1, undefined);
    else if (!history.has(page) && cursor) history.set(page, cursor);

    const cachedPage = pages.current.get(queryKey)?.get(page);
    if (cachedPage) {
      setState({ key: queryKey, page, data: cachedPage, loading: false, error: null, invalidFilter: false });
      return;
    }

    const pageCursor = history.get(page);
    if (page > 1 && !pageCursor) {
      setState({
        key: queryKey,
        page,
        data: null,
        loading: false,
        error: "This transaction page is no longer available. Return to page 1 and continue.",
        invalidFilter: false,
      });
      return;
    }

    const controller = new AbortController();
    setState({ key: queryKey, page, data: null, loading: true, error: null, invalidFilter: false });
    listTransactionsPage(apiQuery, {
      cursor: pageCursor,
      limit: pageSize,
      signal: controller.signal,
    }).then((result) => {
      if (controller.signal.aborted) return;
      const data: TransactionsPageData = {
        rows: result.rows,
        nextCursor: result.nextCursor,
        hasMore: result.hasMore,
        ...(result.total !== undefined ? { total: result.total } : {}),
      };
      let queryPages = pages.current.get(queryKey);
      if (!queryPages) {
        queryPages = new Map();
        pages.current.set(queryKey, queryPages);
      }
      queryPages.set(page, data);
      if (data.nextCursor) history?.set(page + 1, data.nextCursor);
      setState({ key: queryKey, page, data, loading: false, error: null, invalidFilter: false });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setState({
        key: queryKey,
        page,
        data: null,
        loading: false,
        error: error instanceof Error ? error.message : "Could not load transactions.",
        invalidFilter:
          error instanceof ApiError &&
          error.status === 400 &&
          !/cursor/i.test(error.message),
      });
    });

    return () => controller.abort();
  }, [apiQuery, cursor, enabled, page, pageSize, queryKey, retryCount]);

  useOnRecovered(retry);

  const current = state.key === queryKey && state.page === page ? state : null;
  const getCursorForPage = useCallback(
    (targetPage: number) => cursorHistory.current.get(queryKey)?.get(targetPage),
    [queryKey],
  );
  return {
    rows: current?.data?.rows ?? null,
    loading: enabled && (current?.loading ?? true),
    error: current?.error ?? null,
    invalidFilter: current?.invalidFilter ?? false,
    hasMore: current?.data?.hasMore ?? false,
    nextCursor: current?.data?.nextCursor ?? null,
    total: current?.data?.total,
    getCursorForPage,
    retry,
  };
}
