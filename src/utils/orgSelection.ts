/**
 * Per-wallet persistence for the selected organization.
 *
 * The selected org is remembered per connected wallet address, using the same
 * scoping convention as Create Vault drafts (`disciplr:<thing>:v1::<wallet>`).
 * Only the org id string is stored — never wallet or secret material. Every
 * read validates the stored value so a corrupted or hostile localStorage entry
 * can never reach a route or an API call.
 */

export const SELECTED_ORG_PREFIX = 'disciplr:selected-org:v1::';
export const SELECTED_ORG_MAX_LENGTH = 128;

const ORG_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;

/** True when `value` is a non-empty, safe organization id. */
export function isValidOrgId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > SELECTED_ORG_MAX_LENGTH) return false;
  return ORG_ID_PATTERN.test(trimmed);
}

/**
 * localStorage key for a wallet's selected org. Returns null for a missing or
 * blank owner so an anonymous render can never read or write a shared key.
 */
export function getSelectedOrgKey(ownerKey: string | null | undefined): string | null {
  if (typeof ownerKey !== 'string') return null;
  const trimmed = ownerKey.trim();
  if (!trimmed) return null;
  return `${SELECTED_ORG_PREFIX}${trimmed}`;
}

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Best-effort read of a wallet's selected org. Invalid entries are removed. */
export function readSelectedOrg(ownerKey: string | null | undefined): string | null {
  const key = getSelectedOrgKey(ownerKey);
  if (!key) return null;

  const store = storage();
  if (!store) return null;

  let raw: string | null;
  try {
    raw = store.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) return null;

  if (isValidOrgId(raw)) return raw.trim();

  try {
    store.removeItem(key);
  } catch {
    // Discarding an invalid selection is best-effort.
  }
  return null;
}

/** Best-effort write. Returns false for a missing owner, invalid id, or storage failure. */
export function writeSelectedOrg(
  ownerKey: string | null | undefined,
  orgId: string,
): boolean {
  const key = getSelectedOrgKey(ownerKey);
  if (!key || !isValidOrgId(orgId)) return false;

  const store = storage();
  if (!store) return false;

  try {
    store.setItem(key, orgId.trim());
    return true;
  } catch {
    // Quota exceeded / private mode — persistence is best-effort.
    return false;
  }
}

export function clearSelectedOrg(ownerKey: string | null | undefined): void {
  const key = getSelectedOrgKey(ownerKey);
  if (!key) return;

  const store = storage();
  if (!store) return;

  try {
    store.removeItem(key);
  } catch {
    // Best-effort cleanup.
  }
}
