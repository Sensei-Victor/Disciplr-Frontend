import { useLocale, useT, type MessageKey } from "../../i18n";
import { useEffect, useState } from "react";
import { AddressDisplay } from "../AddressDisplay";
import { CountdownDeadline } from "../CountdownDeadline";
import { StatusChip } from "../StatusChip";
import { Text } from "../Text";
import { VaultLifecycle } from "../VaultLifecycle";
import { VaultProgressBar } from "../VaultProgressBar";
import { formatDate, formatDateTime } from "../../utils/format";
import { getExplorerTxUrl } from "../../utils/explorer";
import {
  downloadIcsCalendar,
  icsFilename,
  isValidIcsDeadline,
  vaultDeadlineUid,
  vaultToIcsEvents,
  type AlarmPreference,
} from "../../utils/ics";
import { timelineProgress, TIMELINE_COLLAPSE_LIMIT } from "../../utils/vaultLifecycle";
import type { VaultTimelineSource } from "../../hooks/useVaultDetail";
import type { ApiTimelineEvent, ApiTimelineEventLabel } from "../../services/vaultService";
import type { WalletNetwork } from "../../context/WalletContext";
import type { Vault } from "../../types/vault";
import { VaultCard } from "./VaultCard";
import "./vaultDetail.css";

const EVENT_LABELS: Record<ApiTimelineEventLabel, MessageKey> = {
  create: "vault.detail.txCreate",
  validate: "vault.detail.txValidate",
  release: "vault.detail.txRelease",
  redirect: "vault.detail.txRedirect",
  cancel: "vault.detail.eventCancel",
  update: "vault.detail.eventUpdated",
  unknown: "vault.detail.eventUnknown",
};

export interface VaultTimelineCardProps {
  vault: Vault;
  isActive: boolean;
  /** Server timeline events, or null when the derived fallback is used. */
  timeline: ApiTimelineEvent[] | null;
  /** Which source the rendered timeline comes from (API events or derived). */
  timelineSource: VaultTimelineSource;
  network: WalletNetwork | null;
}

export function VaultTimelineCard({
  vault,
  isActive,
  timeline,
  timelineSource,
  network,
}: VaultTimelineCardProps) {
  const t = useT();
  const { locale } = useLocale();
  const progress = timelineProgress(vault.createdAt, vault.deadline);
  const canExportDeadline = isValidIcsDeadline(vault.deadline);
  const [alarmPreference, setAlarmPreference] =
    useState<AlarmPreference>("both");
  const [showAllEvents, setShowAllEvents] = useState(false);

  // Navigating between vaults reuses the component instance; reset collapsing.
  useEffect(() => {
    setShowAllEvents(false);
  }, [vault.id]);

  const apiEvents = timeline && timeline.length > 0 ? timeline : null;
  const visibleEvents =
    apiEvents && (showAllEvents || apiEvents.length <= TIMELINE_COLLAPSE_LIMIT)
      ? apiEvents
      : apiEvents?.slice(0, TIMELINE_COLLAPSE_LIMIT) ?? null;
  const hiddenEventCount = apiEvents
    ? apiEvents.length - (visibleEvents?.length ?? 0)
    : 0;

  const handleCalendarExport = () => {
    const icsEvents = vaultToIcsEvents(vault, alarmPreference);
    downloadIcsCalendar(
      icsEvents,
      icsFilename(`${vault.name} deadline`, vaultDeadlineUid(vault.id)),
      { alarms: alarmPreference },
    );
  };

  return (
    <VaultCard className="vault-card--spaced">
      <Text role="caption" as="div" className="vault-section-heading">
        {t("vault.detail.timeline")}
      </Text>
      <VaultProgressBar
        value={progress}
        label={t("vault.detail.timelineProgress", { name: vault.name })}
        showValue={false}
      />
      {visibleEvents ? (
        <>
          <ol className="vault-timeline__events" aria-label={t("vault.detail.timelineEvents")}>
            {visibleEvents.map((event) => {
              const explorerUrl = event.txHash
                ? getExplorerTxUrl(event.txHash, network)
                : "";
              return (
                <li key={event.id} className="vault-timeline__event">
                  <Text role="caption" as="div" className="vault-timeline__event-type">
                    {t(EVENT_LABELS[event.label])}
                  </Text>
                  {event.actor ? (
                    <div className="vault-timeline__event-actor">
                      <Text role="caption" as="span" className="vault-timeline__muted">
                        {t("vault.detail.timelineActorLabel")}
                      </Text>
                      <AddressDisplay address={event.actor} network={network} />
                    </div>
                  ) : null}
                  <time
                    dateTime={event.timestamp}
                    className="vault-timeline__event-time"
                  >
                    {formatDateTime(event.timestamp, undefined, locale)}
                  </time>
                  {explorerUrl ? (
                    <a
                      href={explorerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="vault-timeline__tx-link"
                    >
                      {t("vault.detail.timelineViewTx")}
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {hiddenEventCount > 0 ? (
            <button
              type="button"
              className="vault-btn vault-timeline__show-all"
              onClick={() => setShowAllEvents(true)}
            >
              {t("vault.detail.showAllEvents", { count: hiddenEventCount })}
            </button>
          ) : null}
        </>
      ) : (
        <>
          <VaultLifecycle status={vault.status} />
          {timelineSource === "derived" ? (
            <Text role="caption" as="p" className="vault-timeline__derived-hint">
              {t("vault.detail.timelineDerived")}
            </Text>
          ) : null}
        </>
      )}
      <div className="vault-timeline__meta">
        <Text role="caption" as="span" className="vault-timeline__muted">
          {t("vault.detail.createdDate", { date: formatDate(vault.createdAt, undefined, locale) })}
        </Text>
        {vault.cancelledAt ? (
          <Text role="caption" as="span" className="vault-timeline__muted">
            Cancelled {formatDate(vault.cancelledAt)}
          </Text>
        ) : null}
        {isActive ? (
          <CountdownDeadline deadline={vault.deadline} />
        ) : (
          <StatusChip status={vault.status} />
        )}
        <div className="vault-timeline__deadline-group">
          <Text role="caption" as="span" className="vault-timeline__muted">
            {t("vault.detail.deadlineDate", { date: formatDate(vault.deadline, undefined, locale) })}
          </Text>
          {canExportDeadline ? (
            <div className="vault-timeline__calendar-controls">
              <select
                aria-label={t("vault.detail.alarm")}
                value={alarmPreference}
                onChange={(e) =>
                  setAlarmPreference(e.target.value as AlarmPreference)
                }
                className="vault-timeline__alarm-select"
              >
                <option value="both">{t("vault.detail.alarmsBoth")}</option>
                <option value="1day">{t("vault.detail.alarmDay")}</option>
                <option value="1hour">{t("vault.detail.alarmHour")}</option>
                <option value="none">{t("vault.detail.alarmNone")}</option>
              </select>
              <button
                type="button"
                onClick={handleCalendarExport}
                className="vault-btn"
              >
                {t("vault.detail.calendar")}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </VaultCard>
  );
}
