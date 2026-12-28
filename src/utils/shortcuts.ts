import type { MessageKey } from "../i18n";

export interface ShortcutEntry {
  key: string;
  descriptionKey: MessageKey;
}

export const SHORTCUTS: ShortcutEntry[] = [
  { key: '?', descriptionKey: 'shortcuts.showKeyboardShortcuts' },
  { key: 'Esc', descriptionKey: 'shortcuts.closeModal' },
  { key: 'Ctrl/⌘ K', descriptionKey: 'shortcuts.openCommandPalette' },
  { key: 'g d', descriptionKey: 'shortcuts.goToDashboard' },
  { key: 'g v', descriptionKey: 'shortcuts.goToVaults' },
  { key: 'g q', descriptionKey: 'shortcuts.goToVerifierQueue' },
  { key: 'g h', descriptionKey: 'shortcuts.goToHelp' },
  { key: 'c', descriptionKey: 'shortcuts.createVault' },
];
