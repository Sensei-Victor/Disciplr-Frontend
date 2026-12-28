import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider, translate, type TranslateFn } from "../../../i18n";
import { MASTER_VAULTS } from "../../../fixtures/vaults";
import type { Vault } from "../../../types/vault";
import { InfoRow } from "../InfoRow";
import { VaultInfoSection, durationLabel } from "../VaultInfoSection";

vi.mock("../../../context/WalletContext", () => ({
  useWallet: () => ({ address: null, network: "TESTNET" }),
}));

const t: TranslateFn = (key, params) => translate("en", key, params);

function renderSection(vault: Vault) {
  return render(
    <LocaleProvider initialLocale="en">
      <VaultInfoSection vault={vault} network="TESTNET" />
    </LocaleProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("durationLabel", () => {
  const start = "2025-01-01T00:00:00.000Z";

  it("renders 0 days as 0d", () => {
    expect(durationLabel(start, "2025-01-01T00:00:00.000Z", t)).toBe("0d");
  });

  it("renders 29 days as 29d", () => {
    expect(durationLabel(start, "2025-01-30T00:00:00.000Z", t)).toBe("29d");
  });

  it("rounds 30 days to 1mo", () => {
    expect(durationLabel(start, "2025-01-31T00:00:00.000Z", t)).toBe("1mo");
  });

  it("renders 364 days as 12mo", () => {
    expect(durationLabel(start, "2025-12-31T00:00:00.000Z", t)).toBe("12mo");
  });

  it("renders 365 days as 1y", () => {
    expect(durationLabel(start, "2026-01-01T00:00:00.000Z", t)).toBe("1y");
  });

  it("handles end before start as 0d", () => {
    expect(durationLabel(start, "2024-12-01T00:00:00.000Z", t)).toBe("0d");
  });
});

describe("InfoRow", () => {
  it("associates the label with the value via aria-labelledby", () => {
    render(<InfoRow label="Created" value="1 Jan 2025" />);

    const label = screen.getByText("Created");
    const value = screen.getByText("1 Jan 2025");

    expect(label.id).not.toBe("");
    expect(value).toHaveAttribute("aria-labelledby", label.id);
    expect(screen.getByLabelText("Created")).toBe(value);
  });
});

describe("VaultInfoSection", () => {
  it("renders amounts, dates, and duration labels", () => {
    renderSection(MASTER_VAULTS["1"]);

    expect(screen.getByText("Created")).toBeInTheDocument();
    expect(screen.getByText("Deadline")).toBeInTheDocument();
    expect(screen.getByText("Duration")).toBeInTheDocument();
    expect(screen.getByText("Amount")).toBeInTheDocument();
    expect(screen.getByText("12,500.00 USDC")).toBeInTheDocument();
    expect(screen.getByText("2mo")).toBeInTheDocument();
  });

  it("renders amount with 7 decimals", () => {
    renderSection({ ...MASTER_VAULTS["1"], amount: 0.0000001 });

    expect(screen.getByText("0.0000001 USDC")).toBeInTheDocument();
  });

  it("shows settlement anomaly warning when the completed vault has no release transaction", () => {
    const vault: Vault = {
      ...MASTER_VAULTS["2"],
      transactions: MASTER_VAULTS["2"].transactions.filter(
        (tx) => tx.type !== "release",
      ),
    };

    renderSection(vault);

    const alert = screen.getByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(alert).toHaveTextContent(
      "Vault is completed but no release transaction was found in its history.",
    );
  });

  it("does not show a settlement anomaly warning for a consistent vault", () => {
    renderSection(MASTER_VAULTS["2"]);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
