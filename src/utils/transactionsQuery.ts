import type { VaultActivityRecord } from "../services/vaultService";
import type { TransactionSortDir, TransactionSortKey } from "./sortTransactions";

export type TransactionTypeFilter = "all" | VaultActivityRecord["type"];
export type TransactionStatusFilter = "all" | NonNullable<VaultActivityRecord["status"]>;

export interface TransactionsQueryState {
  type: TransactionTypeFilter;
  status: TransactionStatusFilter;
  sort: TransactionSortKey;
  dir: TransactionSortDir;
  page: number;
  cursor?: string;
  dateFrom?: string;
  dateTo?: string;
  amountMin?: string;
  amountMax?: string;
}

export const TRANSACTION_TYPES: readonly VaultActivityRecord["type"][] = [
  "create",
  "validate",
  "release",
  "redirect",
];
export const TRANSACTION_STATUSES: readonly NonNullable<VaultActivityRecord["status"]>[] = [
  "confirmed",
  "pending",
  "failed",
];
export const TRANSACTION_SORT_KEYS: readonly TransactionSortKey[] = [
  "timestamp",
  "amount",
  "fee",
  "type",
];
export const SERVER_TRANSACTION_SORT_KEYS: readonly TransactionSortKey[] = [
  "timestamp",
  "amount",
  "type",
];

export interface TransactionsApiQuery {
  type?: TransactionTypeFilter;
  sort?: TransactionSortKey;
  dir?: TransactionSortDir;
  dateFrom?: string;
  dateTo?: string;
  amountMin?: string;
  amountMax?: string;
  vaultId?: string;
}

export function buildTransactionsQuery(
  query: TransactionsApiQuery,
  options: { cursor?: string; limit?: number } = {},
): URLSearchParams {
  const params = new URLSearchParams();
  if (query.type && query.type !== "all") params.set("type", query.type);
  if (query.vaultId) params.set("vault_id", query.vaultId);
  if (query.dateFrom) params.set("date_from", query.dateFrom);
  if (query.dateTo) params.set("date_to", query.dateTo);
  if (query.amountMin) params.set("amount_min", query.amountMin);
  if (query.amountMax) params.set("amount_max", query.amountMax);
  if (query.sort && query.sort !== "fee") {
    params.set(
      "sortBy",
      query.sort === "timestamp" ? "stellar_timestamp" : query.sort,
    );
    params.set("sortOrder", query.dir ?? DEFAULT_TRANSACTIONS_QUERY.dir);
  }
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.cursor) params.set("cursor", options.cursor);
  return params;
}

export const DEFAULT_TRANSACTIONS_QUERY: TransactionsQueryState = {
  type: "all",
  status: "all",
  sort: "timestamp",
  dir: "desc",
  page: 1,
};

function parseWhitelistedValue<T extends string>(
  value: string | null,
  allowed: readonly T[],
  fallback: T,
): T {
  return value && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function parseTxType(value: string | null): TransactionTypeFilter {
  return parseWhitelistedValue(
    value,
    ["all", ...TRANSACTION_TYPES],
    DEFAULT_TRANSACTIONS_QUERY.type,
  );
}

export function parseTxStatus(value: string | null): TransactionStatusFilter {
  return parseWhitelistedValue(
    value,
    ["all", ...TRANSACTION_STATUSES],
    DEFAULT_TRANSACTIONS_QUERY.status,
  );
}

export function parseTransactionsPage(value: string | null): number {
  if (!value) return DEFAULT_TRANSACTIONS_QUERY.page;
  const page = Number(value);
  return Number.isInteger(page) && page > 0
    ? page
    : DEFAULT_TRANSACTIONS_QUERY.page;
}

export function parseTransactionsQuery(
  searchParams: URLSearchParams,
): TransactionsQueryState {
  return {
    type: parseTxType(searchParams.get("type")),
    status: parseTxStatus(searchParams.get("status")),
    sort: parseWhitelistedValue(
      searchParams.get("sort"),
      TRANSACTION_SORT_KEYS,
      DEFAULT_TRANSACTIONS_QUERY.sort,
    ),
    dir: parseWhitelistedValue(
      searchParams.get("dir"),
      ["asc", "desc"],
      DEFAULT_TRANSACTIONS_QUERY.dir,
    ),
    page: parseTransactionsPage(searchParams.get("page")),
    ...(searchParams.get("cursor") ? { cursor: searchParams.get("cursor") as string } : {}),
    ...(searchParams.get("date_from") ? { dateFrom: searchParams.get("date_from") as string } : {}),
    ...(searchParams.get("date_to") ? { dateTo: searchParams.get("date_to") as string } : {}),
    ...(searchParams.get("amount_min") ? { amountMin: searchParams.get("amount_min") as string } : {}),
    ...(searchParams.get("amount_max") ? { amountMax: searchParams.get("amount_max") as string } : {}),
  };
}
