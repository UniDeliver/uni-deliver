'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAdminAuth } from '../context/AdminAuthContext';
import { AdminApiError } from '../lib/api';

export interface AdminQuery<T> {
  data: T | null;
  error: AdminApiError | Error | null;
  loading: boolean;
  /** True when `data` is from an earlier successful load and the latest load failed. */
  stale: boolean;
  /** When `data` was loaded (epoch ms), or null before the first successful load. */
  updatedAt: number | null;
  reload: () => void;
}

interface Result<T> {
  forKey: string | null;
  data: T | null;
  error: AdminApiError | Error | null;
  updatedAt: number | null;
  /** When the latest load finished, whether it worked or not. */
  settledAt: number;
}

/** How often the live pages refresh (wireframes: "refreshing every 30 s"). */
export const LIVE_REFRESH_MS = 30_000;

/** Trying again on a timer cannot fix a missing or refused sign-in. */
const isAuthError = (e: Error | null) => e instanceof AdminApiError && (e.status === 401 || e.status === 403);

/**
 * Loads data with the admin's token. `key` changes trigger a reload; pass null to skip.
 * The last good data stays visible while reloading or after a failed reload
 * (wireframes: "States every page must handle").
 *
 * `refreshMs` also reloads that long after each load finishes, so requests never overlap. It
 * pauses while the browser tab is hidden and catches up when the tab is shown again.
 */
export function useAdminQuery<T>(
  key: string | null,
  fetcher: (token: string | null) => Promise<T>,
  { refreshMs }: { refreshMs?: number } = {},
): AdminQuery<T> {
  const { token } = useAdminAuth();
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<Result<T>>({ forKey: null, data: null, error: null, updatedAt: null, settledAt: 0 });
  const fetcherRef = useRef(fetcher);
  useLayoutEffect(() => {
    fetcherRef.current = fetcher;
  });

  const requestKey = key === null ? null : `${key}|${token ?? ''}|${nonce}`;

  useEffect(() => {
    if (requestKey === null) return;
    let cancelled = false;
    fetcherRef.current(token).then(
      data => {
        if (cancelled) return;
        const now = Date.now();
        setResult({ forKey: requestKey, data, error: null, updatedAt: now, settledAt: now });
      },
      err => {
        if (!cancelled) {
          const error = err instanceof Error ? err : new Error(String(err));
          setResult(prev => ({ ...prev, forKey: requestKey, error, settledAt: Date.now() }));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [requestKey, token]);

  const reload = useCallback(() => setNonce(n => n + 1), []);
  const loading = requestKey !== null && result.forKey !== requestKey;
  const { settledAt } = result;
  const autoRefresh = requestKey !== null && !loading && !isAuthError(result.error);

  useEffect(() => {
    if (!refreshMs || !autoRefresh) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') return;
      timer = setTimeout(reload, Math.max(0, settledAt + refreshMs - Date.now()));
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [refreshMs, autoRefresh, settledAt, reload]);

  return {
    data: result.data,
    error: result.error,
    loading,
    stale: Boolean(result.error && result.data),
    updatedAt: result.updatedAt,
    reload,
  };
}
