// @vitest-environment jsdom
import { createElement } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../../i18n';
import { en } from '../../i18n/en';
import { es } from '../../i18n/es';
import { useConnectivityStore } from '../../services/connectivity';
import { useWritesBlocked, WRITES_BLOCKED_HINT_ID } from '../useWritesBlocked';

const EXPECTED_HINT =
  'You are offline - actions will be available when the connection returns';

describe('useWritesBlocked', () => {
  beforeEach(() => {
    useConnectivityStore.getState().reset();
    vi.stubEnv('VITE_API', 'https://api.disciplr.test');
  });

  afterEach(() => {
    act(() => useConnectivityStore.getState().reset());
    vi.unstubAllEnvs();
  });

  it('does not block when online in API mode', () => {
    const { result } = renderHook(() => useWritesBlocked());
    expect(result.current).toEqual({ blocked: false, reason: '' });
    expect(WRITES_BLOCKED_HINT_ID).toBe('writes-blocked-hint');
  });

  it('blocks with an explanatory reason when offline or api-down', () => {
    const { result } = renderHook(() => useWritesBlocked());

    act(() => useConnectivityStore.getState().setStatus('offline'));
    expect(result.current.blocked).toBe(true);
    expect(result.current.reason).toBe(EXPECTED_HINT);

    act(() => useConnectivityStore.getState().setStatus('api-down'));
    expect(result.current.blocked).toBe(true);
    expect(result.current.reason).toBe(EXPECTED_HINT);

    act(() => useConnectivityStore.getState().setStatus('online'));
    expect(result.current).toEqual({ blocked: false, reason: '' });
  });

  it('never blocks in fixture/offline-data mode without VITE_API', () => {
    vi.stubEnv('VITE_API', '');
    const { result } = renderHook(() => useWritesBlocked());

    act(() => useConnectivityStore.getState().setStatus('offline'));
    expect(result.current.blocked).toBe(false);
    expect(result.current.reason).toBe('');

    act(() => useConnectivityStore.getState().setStatus('api-down'));
    expect(result.current.blocked).toBe(false);
  });

  it('translates the reason for the active locale', () => {
    const { result } = renderHook(() => useWritesBlocked(), {
      wrapper: ({ children }) =>
        createElement(
          LocaleProvider,
          { initialLocale: 'es', catalogs: { en, es } },
          children,
        ),
    });
    act(() => useConnectivityStore.getState().setStatus('api-down'));
    expect(result.current.blocked).toBe(true);
    expect(result.current.reason).toMatch(/sin conexión/i);
  });
});
