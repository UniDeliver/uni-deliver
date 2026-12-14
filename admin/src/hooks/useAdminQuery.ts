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
  reload: () => void;
}

interface Result<T> {
  forKey: string | null;
  data: T | null;
  error: AdminApiError | Error | null;
}

/**
 * Loads data with the admin's token. `key` changes trigger a reload; pass null to skip.
 * The last good data stays visible while reloading or after a failed reload
 * (wireframes: "States every page must handle").
 */
export function useAdminQuery<T>(key: string | null, fetcher: (token: string | null) => Promise<T>): AdminQuery<T> {
  const { token } = useAdminAuth();
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<Result<T>>({ forKey: null, data: null, error: null });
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
        if (!cancelled) setResult({ forKey: requestKey, data, error: null });
      },
      err => {
        if (!cancelled) {
          const error = err instanceof Error ? err : new Error(String(err));
          setResult(prev => ({ forKey: requestKey, data: prev.data, error }));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [requestKey, token]);

  const reload = useCallback(() => setNonce(n => n + 1), []);
  return {
    data: result.data,
    error: result.error,
    loading: requestKey !== null && result.forKey !== requestKey,
    stale: Boolean(result.error && result.data),
    reload,
  };
}
