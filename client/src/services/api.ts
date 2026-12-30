import type {
  AdminProvider,
  AdminUser,
  AuthUser,
  PublicModel,
  UserRole,
} from '../types';

const TOKEN_KEY = 'md-topo-studio.token.v1';

export function getAuthToken(): string {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore
  }
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const data = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(data.message)) msg = data.message.join('; ');
      else if (data.message) msg = data.message;
    } catch {
      const text = await res.text().catch(() => '');
      if (text) msg = text;
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

// --- Auth ---

export async function loginApi(
  username: string,
  password: string
): Promise<{ token: string; user: AuthUser }> {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function fetchMeApi(): Promise<AuthUser> {
  return apiRequest('/api/auth/me');
}

export async function changePasswordApi(
  oldPassword: string,
  newPassword: string
): Promise<{ ok: boolean }> {
  return apiRequest('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ oldPassword, newPassword }),
  });
}

// --- Foreground Models ---

export async function fetchEnabledModelsApi(): Promise<PublicModel[]> {
  return apiRequest('/api/models');
}

// --- Admin Providers ---

export async function adminListProvidersApi(): Promise<AdminProvider[]> {
  return apiRequest('/api/admin/providers');
}

export interface ProviderPayload {
  name: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  temperature?: number;
  maxRepairRounds?: number;
  enabled?: boolean;
  isDefault?: boolean;
  sortOrder?: number;
}

export async function adminCreateProviderApi(
  payload: ProviderPayload
): Promise<AdminProvider> {
  return apiRequest('/api/admin/providers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminUpdateProviderApi(
  id: number,
  payload: Partial<ProviderPayload>
): Promise<AdminProvider> {
  return apiRequest(`/api/admin/providers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function adminDeleteProviderApi(id: number): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/providers/${id}`, {
    method: 'DELETE',
  });
}

export async function adminTestProviderApi(id: number): Promise<{
  ok: boolean;
  latencyMs: number;
  model?: string;
  sample?: string;
  error?: string;
}> {
  return apiRequest(`/api/admin/providers/${id}/test`, {
    method: 'POST',
  });
}

// --- Admin Users ---

export async function adminListUsersApi(): Promise<AdminUser[]> {
  return apiRequest('/api/admin/users');
}

export async function adminCreateUserApi(payload: {
  username: string;
  password: string;
  role: UserRole;
}): Promise<AdminUser> {
  return apiRequest('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminUpdateUserApi(
  id: number,
  payload: { role?: UserRole; enabled?: boolean; password?: string }
): Promise<AdminUser> {
  return apiRequest(`/api/admin/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function adminDeleteUserApi(id: number): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/users/${id}`, {
    method: 'DELETE',
  });
}
