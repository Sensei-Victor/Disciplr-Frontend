import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Text } from "../components/Text";
import VaultCard from "../components/VaultCard";
import { Pagination } from "../components/Pagination";
import { apiListOrgVaults } from "../services/orgApi";
import { vaultProgressPct } from "../utils/vaultLifecycle";
import { ORG_VAULTS_PAGE_SIZE } from "../utils/orgPagination";
import type { Vault } from "../types/vault";
import { useT, type MessageKey } from "../i18n";

const ORG_VAULT_STATUSES = [
  "all",
  "active",
  "pending_validation",
  "completed",
  "failed",
  "cancelled",
] as const;

type OrgVaultStatus = (typeof ORG_VAULT_STATUSES)[number];

const STATUS_LABEL_KEYS: Record<OrgVaultStatus, MessageKey> = {
  all: "vaults.status.all",
  active: "vaults.status.active",
  pending_validation: "vaults.status.pending_validation",
  completed: "vaults.status.completed",
  failed: "vaults.status.failed",
  cancelled: "vaults.status.cancelled",
};

function parseStatus(value: string | null): OrgVaultStatus {
  return (ORG_VAULT_STATUSES as readonly string[]).includes(value ?? "")
    ? (value as OrgVaultStatus)
    : "all";
}

function parsePage(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

/**
 * Read-only organization vault list (`/orgs/:orgId/vaults`).
 * Reuses VaultCard and Pagination, with a status filter and server-side paging.
 */
export default function OrgVaults() {
  const t = useT();
  const { orgId } = useParams<{ orgId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = parseStatus(searchParams.get("status"));
  const page = parsePage(searchParams.get("page"));

  const [items, setItems] = useState<Vault[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestIdRef = useRef(0);

  const trimmedOrgId = orgId?.trim() ?? "";

  useEffect(() => {
    if (!trimmedOrgId) {
      setItems([]);
      setTotal(0);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    apiListOrgVaults(
      trimmedOrgId,
      {
        status: status === "all" ? undefined : status,
        page,
        pageSize: ORG_VAULTS_PAGE_SIZE,
      },
      controller.signal,
    )
      .then((result) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setItems(result.items);
        setTotal(result.total);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setLoading(false);
        setError(err instanceof Error ? err.message : String(err));
      });

    return () => controller.abort();
  }, [trimmedOrgId, status, page, reloadKey]);

  const pageCount = Math.max(1, Math.ceil(total / ORG_VAULTS_PAGE_SIZE));

  // If the requested page no longer exists (e.g. after filtering), go back to 1.
  useEffect(() => {
    if (!loading && !error && page > pageCount) {
      const next = new URLSearchParams(searchParams);
      next.delete("page");
      setSearchParams(next, { replace: true });
    }
  }, [loading, error, page, pageCount, searchParams, setSearchParams]);

  const updateStatus = useCallback(
    (nextStatus: OrgVaultStatus) => {
      const next = new URLSearchParams(searchParams);
      if (nextStatus === "all") next.delete("status");
      else next.set("status", nextStatus);
      next.delete("page");
      setSearchParams(next);
    },
    [searchParams, setSearchParams],
  );

  const updatePage = useCallback(
    (nextPage: number) => {
      const next = new URLSearchParams(searchParams);
      if (nextPage <= 1) next.delete("page");
      else next.set("page", String(nextPage));
      setSearchParams(next);
    },
    [searchParams, setSearchParams],
  );

  const pagination = useMemo(
    () => ({
      currentPage: Math.min(page, pageCount),
      pageCount,
      totalItems: total,
    }),
    [page, pageCount, total],
  );

  if (!trimmedOrgId) {
    return (
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "var(--spacing-4)" }}>
        <Text role="title" as="h1">{t("orgVaults.title")}</Text>
        <div role="status" style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--muted)" }}>
          <p style={{ margin: "0 0 8px" }}>{t("orgVaults.empty.message")}</p>
          <Link to="/docs" style={{ color: "var(--accent)" }}>
            {t("orgVaults.empty.docsLink")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", padding: "var(--spacing-4)" }}>
      <div style={{ marginBottom: 20 }}>
        <Text role="title" as="h1">{t("orgVaults.title")}</Text>
        <Text role="body" as="p" style={{ color: "var(--muted)", margin: "4px 0 0" }}>
          {t("orgVaults.subtitle")}
        </Text>
        <Text role="caption" as="p" style={{ color: "var(--muted)", margin: "4px 0 0" }}>
          {t("orgVaults.orgLabel", { orgId: trimmedOrgId })}
        </Text>
      </div>

      <div
        role="tablist"
        aria-label={t("orgVaults.statusFilterLabel")}
        style={{ display: "flex", gap: 8, margin: "16px 0", flexWrap: "wrap" }}
      >
        {ORG_VAULT_STATUSES.map((st) => {
          const selected = status === st;
          return (
            <button
              key={st}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => updateStatus(st)}
              style={{
                padding: "6px 14px",
                borderRadius: 999,
                cursor: "pointer",
                border: "1px solid var(--border, #8884)",
                font: "inherit",
                fontSize: 13,
                background: selected ? "var(--accent)" : "transparent",
                color: selected ? "var(--accent-fg)" : "inherit",
              }}
            >
              {t(STATUS_LABEL_KEYS[st])}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" aria-label={t("orgVaults.title")}>
        {error && (
          <div
            role="alert"
            style={{
              padding: "2rem 1rem",
              textAlign: "center",
              background: "var(--danger-transparent, #fff5f5)",
              border: "1px solid var(--danger, #e53e3e)",
              borderRadius: "var(--radius)",
              color: "var(--danger, #e53e3e)",
              margin: "16px 0",
            }}
          >
            <p style={{ margin: "0 0 12px" }}>{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              style={{
                padding: "6px 16px",
                borderRadius: "var(--radius)",
                background: "var(--accent)",
                color: "var(--accent-fg)",
                border: "none",
                cursor: "pointer",
                font: "inherit",
              }}
            >
              {t("vaults.retry")}
            </button>
          </div>
        )}

        {loading && !error && (
          <p aria-live="polite" style={{ color: "var(--muted)", margin: "24px 0" }}>
            {t("orgVaults.loading")}
          </p>
        )}

        {!loading && !error && items.length === 0 && (
          <div style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--muted)" }}>
            <p style={{ margin: "0 0 8px" }}>{t("orgVaults.empty.message")}</p>
            <Link to="/docs" style={{ color: "var(--accent)" }}>
              {t("orgVaults.empty.docsLink")}
            </Link>
          </div>
        )}

        {!loading && !error && items.length > 0 && (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                gap: 16,
              }}
            >
              {items.map((v) => (
                <VaultCard
                  key={v.id}
                  id={v.id}
                  name={v.name}
                  amount={v.amount}
                  currency={v.currency}
                  status={v.status}
                  deadline={v.deadline}
                  progressPct={vaultProgressPct(v)}
                  linkTo={`/vaults/${v.id}`}
                />
              ))}
            </div>

            {pagination.pageCount > 1 && (
              <div style={{ marginTop: 24 }}>
                <Pagination
                  pagination={pagination}
                  onPageChange={updatePage}
                  ariaLabel={t("orgVaults.paginationAria")}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
