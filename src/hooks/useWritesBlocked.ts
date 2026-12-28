import { useT } from '../i18n';
import { isApiEnabled } from '../services/api';
import { useConnectivityStore } from '../services/connectivity';

export const WRITES_BLOCKED_HINT_ID = 'writes-blocked-hint';
export const WRITES_BLOCKED_MODAL_HINT_ID = 'writes-blocked-modal-hint';

export interface WritesBlockedResult {
  blocked: boolean;
  reason: string;
}

export function useWritesBlocked(): WritesBlockedResult {
  const t = useT();
  const status = useConnectivityStore((state) => state.status);
  const blocked = isApiEnabled() && status !== 'online';

  return {
    blocked,
    reason: blocked ? t('connectivity.writesBlocked') : '',
  };
}
