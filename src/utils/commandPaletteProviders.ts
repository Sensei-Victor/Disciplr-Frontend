import type { HelpArticle } from "../help/types";
import { searchArticles } from "../help/search";
import type { Vault } from "../types/vault";
import { formatUsdc } from "./format";
import type { PaletteCommand, RankedPaletteItem } from "./commandPalette";

const NAVIGATION_COMMANDS: PaletteCommand[] = [
  {
    id: "action-dashboard",
    titleKey: "commandPalette.command.dashboard.title",
    descriptionKey: "commandPalette.command.dashboard.description",
    secondaryLabel: "Dashboard",
    to: "/dashboard",
    group: "Navigation",
    keywords: ["home", "stats", "summary"],
  },
  {
    id: "action-vaults",
    titleKey: "commandPalette.command.vaults.title",
    descriptionKey: "commandPalette.command.vaults.description",
    secondaryLabel: "Vaults",
    to: "/vaults",
    group: "Navigation",
    keywords: ["browse", "list", "all"],
  },
  {
    id: "action-create-vault",
    titleKey: "commandPalette.command.createVault.title",
    descriptionKey: "commandPalette.command.createVault.description",
    secondaryLabel: "Create Vault",
    to: "/vaults/create",
    group: "Actions",
    keywords: ["new", "start", "cv"],
  },
  {
    id: "action-verifier-queue",
    titleKey: "commandPalette.command.verifierQueue.title",
    descriptionKey: "commandPalette.command.verifierQueue.description",
    secondaryLabel: "Verifier Queue",
    to: "/verifier/queue",
    group: "Navigation",
    keywords: ["validations", "pending", "review"],
  },
  {
    id: "action-verifier-history",
    titleKey: "commandPalette.command.verifierHistory.title",
    descriptionKey: "commandPalette.command.verifierHistory.description",
    secondaryLabel: "Verifier History",
    to: "/verifier/history",
    group: "Navigation",
    keywords: ["validations", "history", "past", "completed"],
  },
  {
    id: "action-analytics",
    titleKey: "commandPalette.command.analytics.title",
    descriptionKey: "commandPalette.command.analytics.description",
    secondaryLabel: "Analytics",
    to: "/analytics",
    group: "Navigation",
    keywords: ["stats", "metrics", "charts"],
  },
  {
    id: "action-transactions",
    titleKey: "commandPalette.command.transactions.title",
    descriptionKey: "commandPalette.command.transactions.description",
    secondaryLabel: "Transactions",
    to: "/transactions",
    group: "Navigation",
    keywords: ["history", "activity", "txs", "tx"],
  },
  {
    id: "action-notifications",
    titleKey: "commandPalette.command.notifications.title",
    descriptionKey: "commandPalette.command.notifications.description",
    secondaryLabel: "Notifications",
    to: "/notifications",
    group: "Navigation",
    keywords: ["alerts", "updates"],
  },
  {
    id: "action-notification-settings",
    titleKey: "commandPalette.command.notificationSettings.title",
    descriptionKey: "commandPalette.command.notificationSettings.description",
    secondaryLabel: "Notification Settings",
    to: "/notifications/settings",
    group: "Navigation",
    keywords: ["alerts", "preferences", "config", "settings"],
  },
  {
    id: "action-help",
    titleKey: "commandPalette.command.help.title",
    descriptionKey: "commandPalette.command.help.description",
    secondaryLabel: "Help",
    to: "/help",
    group: "Navigation",
    keywords: ["support", "faq", "help center"],
  },
  {
    id: "action-docs",
    titleKey: "commandPalette.command.docs.title",
    descriptionKey: "commandPalette.command.docs.description",
    secondaryLabel: "Docs",
    to: "/docs",
    group: "Navigation",
    keywords: ["documentation", "guide", "api"],
  },
  {
    id: "action-privacy",
    titleKey: "commandPalette.command.privacy.title",
    descriptionKey: "commandPalette.command.privacy.description",
    secondaryLabel: "Privacy & Data",
    to: "/settings/privacy",
    group: "Navigation",
    keywords: ["privacy", "settings", "export", "delete", "account", "data"],
  },
];

export function getNavigationCommands(): PaletteCommand[] {
  return NAVIGATION_COMMANDS.map((item) => ({
    ...item,
    keywords: item.keywords ? [...item.keywords] : undefined,
  }));
}

export function getActionCommands(toggleTheme?: () => void): PaletteCommand[] {
  const actions: PaletteCommand[] = [];
  if (toggleTheme) {
    actions.push({
      id: "action-theme-toggle",
      titleKey: "commandPalette.command.themeToggle.title",
      descriptionKey: "commandPalette.command.themeToggle.description",
      secondaryLabel: "Toggle Theme",
      group: "Actions",
      keywords: ["dark", "light", "mode", "color", "theme", "appearance"],
      perform: toggleTheme,
    });
  }

  actions.push({
    id: "action-shortcuts-help",
    titleKey: "commandPalette.command.shortcutsHelp.title",
    descriptionKey: "commandPalette.command.shortcutsHelp.description",
    secondaryLabel: "Keyboard Shortcuts",
    group: "Actions",
    keywords: ["hotkeys", "shortcuts", "keybindings", "keys"],
    perform: () => {
      window.dispatchEvent(new CustomEvent("disciplr:open-shortcuts"));
    },
  });
  return actions;
}

export function getVaultCommands(vaults: Vault[]): PaletteCommand[] {
  return vaults.map((vault) => ({
    id: `vault-${vault.id}`,
    titleKey: "commandPalette.command.vault.title",
    descriptionKey: "commandPalette.command.vault.description",
    titleParams: { name: vault.name },
    descriptionParams: {
      id: vault.id,
      amount: formatUsdc(vault.amount),
      currency: vault.currency,
    },
    to: `/vaults/${vault.id}`,
    group: "Vaults",
    kind: "vault",
    keywords: [vault.id, `${vault.amount}`, vault.currency],
  }));
}

export const HELP_SEARCH_MIN_LENGTH = 2;
export const HELP_SEARCH_MAX_RESULTS = 5;

/**
 * Searches bundled help articles using `searchArticles` and returns the top 5
 * ranked matches as `kind: "help"` palette items in the "Help" group.
 * Returns an empty array for queries shorter than 2 characters.
 */
export function getHelpCommands(
  query: string,
  articles: HelpArticle[] = [],
): RankedPaletteItem[] {
  const trimmed = query.trim();
  if (trimmed.length < HELP_SEARCH_MIN_LENGTH || articles.length === 0) {
    return [];
  }

  return searchArticles(articles, trimmed)
    .slice(0, HELP_SEARCH_MAX_RESULTS)
    .map(({ article, score }) => ({
      item: {
        id: `help-${article.slug}`,
        label: article.title,
        description: article.summary,
        to: `/help/articles/${article.slug}`,
        group: "Help",
        kind: "help",
        keywords: article.keywords,
      },
      score,
    }));
}
