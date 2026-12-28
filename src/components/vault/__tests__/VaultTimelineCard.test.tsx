// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useVaultDetail } from "../../../hooks/useVaultDetail";
import { VaultTimelineCard } from "../VaultTimelineCard";
import { parseApiTimelineEvent } from "../../../services/api";
import type { ApiTimelineEvent } from "../../../services/vaultService";
import { clearCache } from "../../../services/queryCache";
import { getVault, getVaultTimeline } from "../../../services/vaultService";
import { MASTER_VAULTS } from "../../../fixtures/vaults";
import { TIMELINE_COLLAPSE_LIMIT } from "../../../utils/vaultLifecycle";
import { truncateMiddle } from "../../../utils/truncate";
import type { Vault } from "../../../types/vault";

vi.mock("../../../services/vaultService", () => ({
  getVault: vi.fn(),
  getVaultTimeline: vi.fn(),
  vaultTimelineCacheKey: (id: string) => `vault:timeline:${id}`,
}));

const mockGetVault = vi.mocked(getVault);
const mockGetVaultTimeline = vi.mocked(getVaultTimeline);

const VALID_HASH_1 =
  "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";
const VALID_HASH_2 =
  "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
const VALID_HASH_3 =
  "ffeeddccbbaa00998877665544332211ffeeddccbbaa00998877665544332211";
// Valid checksum-free Stellar-shaped public keys (G + 55 chars) for display.
const ACTOR_1 = "GBVZ3KQKM4XNQPBEZMXPOLKQKM4XNQPBEZMXPOLKQKM4XNQPBEZMXPO";
const ACTOR_2 = "GVERIF3KQKM4XNQPBEZMXPOLKQKM4XNQPBEZMXPOLKQKM4XNQPBEZMXP";

const validVault: Vault = MASTER_VAULTS["1"];

function makeVault(overrides: Partial<Vault> = {}): Vault {
  return {
    ...validVault,
    id: "vault-42",
    name: "Alpha Vault",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    deadline: "2026-12-31T00:00:00.000Z",
    milestones: [],
    transactions: [],
    ...overrides,
  };
}

/** Raw backend timeline rows, mirroring GET /vaults/:id/timeline items. */
const RAW_TIMELINE = [
  {
    timestamp: "2026-01-02T10:00:00.000Z",
    data: { type: "create", tx_hash: VALID_HASH_1, amount: "1000", from_account: ACTOR_1 },
  },
  {
    timestamp: "2026-01-03T11:30:00.000Z",
    data: { type: "validate", tx_hash: VALID_HASH_2, verifier: ACTOR_2 },
  },
  {
    timestamp: "2026-01-04T12:00:00.000Z",
    data: { action: "vault.cancelled", actor_user_id: "user-7", creator: ACTOR_1 },
  },
];

/** The service-level drop step: keep only events that parse successfully. */
function parseTimeline(raws: unknown[]): ApiTimelineEvent[] {
  const events: ApiTimelineEvent[] = [];
  raws.forEach((raw) => {
    const parsed = parseApiTimelineEvent(raw);
    if (parsed.ok) events.push(parsed.value);
  });
  return events;
}

function renderCard(props: {
  vault?: Vault;
  timeline: ApiTimelineEvent[] | null;
  timelineSource: "loading" | "api" | "derived";
}) {
  return render(
    <MemoryRouter>
      <VaultTimelineCard
        vault={props.vault ?? makeVault()}
        isActive
        timeline={props.timeline}
        timelineSource={props.timelineSource}
        network="TESTNET"
      />
    </MemoryRouter>,
  );
}

describe("VaultTimelineCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearCache();
    mockGetVault.mockResolvedValue(validVault);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders three parsed API events in order as an <ol> of <li> with <time dateTime> and explorer links", () => {
    const events = parseTimeline(RAW_TIMELINE);
    expect(events).toHaveLength(3);

    const { container } = renderCard({ timeline: events, timelineSource: "api" });

    const list = container.querySelector("ol.vault-timeline__events");
    expect(list).not.toBeNull();
    const items = Array.from(list!.querySelectorAll("li"));
    expect(items).toHaveLength(3);

    // Ordered rendering: labels follow the chronological event order.
    expect(items[0].textContent).toContain("Vault Created");
    expect(items[1].textContent).toContain("Milestone Validated");
    expect(items[2].textContent).toContain("Vault Cancelled");

    // Each item carries its timestamp in a <time dateTime="..."> element.
    const times = Array.from(list!.querySelectorAll("time"));
    expect(times.map((node) => node.getAttribute("dateTime"))).toEqual([
      "2026-01-02T10:00:00.000Z",
      "2026-01-03T11:30:00.000Z",
      "2026-01-04T12:00:00.000Z",
    ]);

    // Actor addresses render through AddressDisplay (truncated, never raw).
    expect(screen.getAllByText(truncateMiddle(ACTOR_1, 6, 4)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(truncateMiddle(ACTOR_2, 6, 4)).length).toBeGreaterThan(0);

    // Transaction hashes link to the explorer; audit rows carry no hash link.
    const links = screen.getAllByRole("link", { name: "View transaction" });
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      `https://stellar.expert/explorer/testnet/tx/${VALID_HASH_1}`,
      `https://stellar.expert/explorer/testnet/tx/${VALID_HASH_2}`,
    ]);
    links.forEach((link) => expect(link.getAttribute("rel")).toContain("noopener"));

    // The API path replaces the derived lifecycle stages.
    expect(container.querySelector(".vault-timeline__derived-hint")).toBeNull();
  });

  it("renders unknown event types with a neutral label instead of crashing", () => {
    const events = parseTimeline([
      {
        timestamp: "2026-01-05T09:00:00.000Z",
        data: { type: "stake", tx_hash: VALID_HASH_3, from_account: ACTOR_1 },
      },
      {
        timestamp: "2026-01-06T09:00:00.000Z",
        data: { action: "vault.disputed" },
      },
    ]);
    expect(events.map((e) => e.label)).toEqual(["unknown", "unknown"]);

    const { container } = renderCard({ timeline: events, timelineSource: "api" });
    expect(screen.getAllByText("Vault Event")).toHaveLength(2);
    expect(container.querySelectorAll("li")).toHaveLength(2);
  });

  it("drops an event missing its createdAt/timestamp before rendering", () => {
    const events = parseTimeline([
      RAW_TIMELINE[0],
      { data: { type: "release", amount: "5" } }, // no timestamp: dropped by the parser
      RAW_TIMELINE[2],
    ]);
    expect(events).toHaveLength(2);

    const { container } = renderCard({ timeline: events, timelineSource: "api" });
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(screen.getByText("Vault Created")).toBeInTheDocument();
    expect(screen.getByText("Vault Cancelled")).toBeInTheDocument();
    expect(screen.queryByText("Funds Released")).not.toBeInTheDocument();
  });

  it("collapses more than ten events behind a Show all button and expands on click", async () => {
    const raws = Array.from({ length: TIMELINE_COLLAPSE_LIMIT + 2 }, (_, i) => ({
      timestamp: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
      data: { type: "validate", tx_hash: `${VALID_HASH_1}` },
    }));
    const events = parseTimeline(raws);
    expect(events).toHaveLength(TIMELINE_COLLAPSE_LIMIT + 2);

    const { container } = renderCard({ timeline: events, timelineSource: "api" });

    const list = container.querySelector("ol.vault-timeline__events")!;
    expect(list.querySelectorAll("li")).toHaveLength(TIMELINE_COLLAPSE_LIMIT);

    const showAll = screen.getByRole("button", { name: "Show all (2)" });
    await userEvent.click(showAll);

    expect(list.querySelectorAll("li")).toHaveLength(TIMELINE_COLLAPSE_LIMIT + 2);
    expect(screen.queryByRole("button", { name: /Show all/ })).not.toBeInTheDocument();
  });

  it("falls back to the derived lifecycle stages with a Derived hint when the timeline fetch rejects", async () => {
    mockGetVaultTimeline.mockRejectedValue(new Error("timeline unavailable"));

    const { result } = renderHookDetail("1");

    await waitFor(() => expect(result.current.view.status).toBe("ready"));
    expect(result.current.timelineSource).toBe("derived");
    expect(result.current.timeline).toBeNull();

    const { container } = renderCard({
      timeline: result.current.timeline,
      timelineSource: result.current.timelineSource,
    });

    // Derived fallback: lifecycle stages render and no event list is shown.
    expect(screen.getByText("Created")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Pending Validation")).toBeInTheDocument();
    expect(screen.getByText("Derived from vault status")).toBeInTheDocument();
    expect(container.querySelector("ol.vault-timeline__events")).toBeNull();
  });

  it("does not refetch the timeline on re-render (cache hit)", async () => {
    mockGetVaultTimeline.mockResolvedValue(parseTimeline(RAW_TIMELINE));

    const hook = renderHookDetail("1");
    await waitFor(() => expect(hook.result.current.timelineSource).toBe("api"));

    hook.rerender();
    hook.rerender();
    await Promise.resolve();

    hook.unmount();

    const second = renderHookDetail("1");
    await waitFor(() => expect(second.result.current.timelineSource).toBe("api"));
    second.unmount();

    expect(mockGetVaultTimeline).toHaveBeenCalledTimes(1);
    expect(mockGetVault).toHaveBeenCalledTimes(1);
  });
});

/** Renders the real hook (mocked service seam) for integration assertions. */
function renderHookDetail(id: string) {
  return renderHook(() => useVaultDetail(id));
}
