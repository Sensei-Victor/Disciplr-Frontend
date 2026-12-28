import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { isApiEnabled } from '../services/api';
import {
  useConnectivityStore,
  type ConnectivityStatus,
} from '../services/connectivity';

export function WritesRecoveredStatus() {
  const t = useT();
  const status = useConnectivityStore((state) => state.status);
  const previousStatusRef = useRef<ConnectivityStatus>(status);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const previous = previousStatusRef.current;
    previousStatusRef.current = status;
    if (!isApiEnabled()) return;
    if ((previous === 'offline' || previous === 'api-down') && status === 'online') {
      setAnnouncement(t('connectivity.writesAvailable'));
      const timer = window.setTimeout(() => setAnnouncement(''), 5000);
      return () => window.clearTimeout(timer);
    }
  }, [status, t]);

  return (
    <span role="status" aria-live="polite" className="sr-only">
      {announcement}
    </span>
  );
}
