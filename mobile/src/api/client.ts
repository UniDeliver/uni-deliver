import Constants from 'expo-constants';
import { ApiResponse } from '@unideliver/shared';

const API_PORT = 4000;

/**
 * EXPO_PUBLIC_API_URL wins when set (staging/prod builds). In development, a phone can't reach
 * the Mac via "localhost", so reuse the LAN host Metro is serving from (e.g. 192.168.x.x:8081).
 */
function resolveApiBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (__DEV__ && devHost) return `http://${devHost}:${API_PORT}/api/v1`;
  return `http://localhost:${API_PORT}/api/v1`;
}

const API_BASE_URL = resolveApiBaseUrl();
export const API_SOCKET_URL =
  process.env.EXPO_PUBLIC_SOCKET_URL || new URL(API_BASE_URL).origin;

let tokenGetter: (() => Promise<string | null>) | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setAuthTokenProvider(provider: () => Promise<string | null>) {
  tokenGetter = provider;
}

export async function getAuthToken(): Promise<string | null> {
  return tokenGetter ? tokenGetter() : null;
}

export function setOnUnauthorized(callback: () => void) {
  onUnauthorizedCallback = callback;
}

export interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
}

export class ApiError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(message: string, code: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export async function apiClient<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (!options.skipAuth && tokenGetter) {
    const token = await tokenGetter();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  let response: Response;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 15000) : null;

  try {
    response = await fetch(url, {
      ...options,
      headers,
      ...(controller && !options.signal ? { signal: controller.signal } : {}),
    });
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    throw new ApiError(
      isTimeout
        ? 'Request timed out. Please check your connection and try again.'
        : 'You appear to be offline or the server is unreachable. Check your connection and try again.',
      'NETWORK_ERROR',
      0,
    );
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data: ApiResponse<T> = isJson ? await response.json() : null;

  if (!response.ok) {
    // Only an authenticated request means "session expired"; a 401 from /auth/login is just a wrong password
    if (response.status === 401 && !options.skipAuth && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }

    const errorCode = data?.error?.code || 'UNKNOWN_ERROR';
    const errorMessage = data?.error?.message || `Request failed with status ${response.status}`;
    const errorDetails = data?.error?.details;

    throw new ApiError(errorMessage, errorCode, response.status, errorDetails);
  }

  return (data as any)?.data !== undefined ? ((data as any).data as T) : (data as unknown as T);
}
