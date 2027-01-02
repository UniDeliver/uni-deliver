import { ApiResponse, UserDto } from '@unideliver/shared';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class AdminApiError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(message: string, code: string, status: number, details?: unknown) {
    super(message);
    this.name = 'AdminApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** Like adminApiClient, but keeps the `{ data, meta }` envelope for paginated lists. */
export async function adminApiPage<T>(
  endpoint: string,
  token?: string | null,
  options: RequestInit = {}
): Promise<{ data: T; meta: { page: number; limit: number; total: number } }> {
  return adminApiClient(endpoint, token, options, { keepEnvelope: true });
}

export async function adminApiClient<T>(
  endpoint: string,
  token?: string | null,
  options: RequestInit = {},
  { keepEnvelope = false }: { keepEnvelope?: boolean } = {}
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const headers = new Headers(options.headers || {});

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!headers.has('Content-Type') && !isFormData) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data: ApiResponse<T> = isJson ? await response.json() : null;

  if (!response.ok) throw toApiError(response, data);

  if (keepEnvelope) return data as unknown as T;
  const envelope = data as { data?: T } | null;
  return envelope?.data !== undefined ? envelope.data : (data as unknown as T);
}

function toApiError(response: Response, data: ApiResponse<unknown> | null): AdminApiError {
  const message = data?.error?.message || `Request failed with status ${response.status}`;
  return new AdminApiError(message, data?.error?.code || 'UNKNOWN_ERROR', response.status, data?.error?.details);
}

/** Fetches a file with the admin's token and saves it as `filename`. */
export async function adminApiDownload(endpoint: string, token: string | null, filename: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw toApiError(response, await response.json().catch(() => null));

  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Give the browser time to start the download before the file is released.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const adminAuthApi = {
  async getMe(token: string): Promise<{ user: UserDto }> {
    return adminApiClient<{ user: UserDto }>('/auth/me', token, { method: 'GET' });
  },

  async session(token: string): Promise<{ user: UserDto }> {
    return adminApiClient<{ user: UserDto }>('/auth/session', token, { method: 'POST' });
  },
};
