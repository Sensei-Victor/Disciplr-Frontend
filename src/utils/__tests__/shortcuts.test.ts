import { describe, it, expect } from 'vitest';
import { SHORTCUTS, type ShortcutEntry } from '../shortcuts';

describe('SHORTCUTS registry', () => {
  it('exports an array', () => {
    expect(Array.isArray(SHORTCUTS)).toBe(true);
  });

  it('each entry has a non-empty key and descriptionKey', () => {
    SHORTCUTS.forEach((entry: ShortcutEntry) => {
      expect(typeof entry.key).toBe('string');
      expect(entry.key.length).toBeGreaterThan(0);
      expect(typeof entry.descriptionKey).toBe('string');
      expect(entry.descriptionKey.length).toBeGreaterThan(0);
    });
  });

  it('contains a ? entry that opens the shortcuts overlay', () => {
    const entry = SHORTCUTS.find(s => s.key === '?');
    expect(entry).toBeDefined();
    expect(entry?.descriptionKey).toBe('shortcuts.showKeyboardShortcuts');
  });

  it('contains an Esc entry for closing modals', () => {
    const entry = SHORTCUTS.find(s => s.key === 'Esc');
    expect(entry).toBeDefined();
    expect(entry?.descriptionKey).toBe('shortcuts.closeModal');
  });

  it('contains a Ctrl/⌘ K entry that opens the command palette', () => {
    const entry = SHORTCUTS.find(s => s.key === 'Ctrl/⌘ K');
    expect(entry).toBeDefined();
    expect(entry?.descriptionKey).toBe('shortcuts.openCommandPalette');
  });

  it('has no duplicate keys', () => {
    const keys = SHORTCUTS.map(s => s.key);
    const uniqueKeys = new Set(keys);
    expect(uniqueKeys.size).toBe(keys.length);
  });

  it('ShortcutEntry type enforces key and descriptionKey fields', () => {
    const entry: ShortcutEntry = { key: 'x', descriptionKey: 'shortcuts.closeModal' };
    expect(entry.key).toBe('x');
    expect(entry.descriptionKey).toBe('shortcuts.closeModal');
  });
});
