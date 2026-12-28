import { describe, expect, it, vi } from "vitest";
import type { Vault } from "../../types/vault";
import {
  getActionCommands,
  getHelpCommands,
  getNavigationCommands,
  getVaultCommands,
} from "../commandPaletteProviders";
import { articles } from "../../help/articles";
import { en, translate } from "../../i18n";
import { resolvePaletteCommands } from "../commandPalette";

const vault: Vault = {
  id: "alpha-1",
  name: "Alpha Vault",
  status: "active",
  amount: 12500,
  currency: "USDC",
  createdAt: "2024-01-01T00:00:00Z",
  deadline: "2024-07-01T00:00:00Z",
  creatorAddress: "GCREATOR",
  successAddress: "GSUCCESS",
  failureAddress: "GFAILURE",
  contractAddress: "CCONTRACT",
  milestones: [],
  transactions: [],
};

describe("command palette providers", () => {
  it("provides navigation and action items without requiring a DOM", () => {
    const toggleTheme = vi.fn();
    const items = [...getNavigationCommands(), ...getActionCommands(toggleTheme)];

    expect(items).toContainEqual(
      expect.objectContaining({ id: "action-dashboard", to: "/dashboard" }),
    );
    expect(items).toContainEqual(
      expect.objectContaining({ id: "action-theme-toggle", group: "Actions" }),
    );
    expect(items.find((item) => item.id === "action-theme-toggle")?.perform).toBe(
      toggleTheme,
    );
  });

  it("returns translation keys for navigation, actions, and vaults", () => {
    const commands = [
      ...getNavigationCommands(),
      ...getActionCommands(),
      ...getVaultCommands([vault]),
    ];

    for (const command of commands) {
      expect(typeof command.titleKey).toBe("string");
      expect(typeof command.descriptionKey).toBe("string");
      expect(en[command.titleKey]).toBeDefined();
      expect(en[command.descriptionKey]).toBeDefined();
    }

    expect(getVaultCommands([vault])).toEqual([
      expect.objectContaining({
        id: "vault-alpha-1",
        titleKey: "commandPalette.command.vault.title",
        titleParams: { name: "Alpha Vault" },
        to: "/vaults/alpha-1",
        kind: "vault",
        group: "Vaults",
      }),
    ]);

    const resolved = resolvePaletteCommands(getVaultCommands([vault]), (key, params) =>
      translate("en", key, params, { en }),
    );
    expect(resolved[0].label).toBe("Alpha Vault");
  });

  it("returns no help items for queries shorter than 2 characters", () => {
    expect(getHelpCommands("", articles)).toEqual([]);
    expect(getHelpCommands("t", articles)).toEqual([]);
    expect(getHelpCommands(" ", articles)).toEqual([]);
  });

  it("returns matching help articles in a Help group navigating to /help/articles/:slug", () => {
    const results = getHelpCommands("trustline", articles);
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(5);
    expect(results[0].item).toEqual(
      expect.objectContaining({
        id: "help-usdc-trustlines",
        label: expect.stringMatching(/USDC trustlines/i),
        to: "/help/articles/usdc-trustlines",
        kind: "help",
        group: "Help",
      }),
    );
  });
});
