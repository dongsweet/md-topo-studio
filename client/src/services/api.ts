import type {
  AdminModel,
  AdminProvider,
  AdminUser,
  ApiProtocol,
  AuthUser,
  ChatTurn,
  DocMode,
  PromptSettings,
  PublicModel,
  StudioDoc,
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

  const res = await fetch(url, { cache: 'no-store', ...options, headers });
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

// --- Cloud Documents & Chat Sessions ---

export async function listDocsApi(): Promise<StudioDoc[]> {
  return apiRequest('/api/docs');
}

export async function createDocApi(payload: {
  name?: string;
  mode: DocMode;
  content?: string;
}): Promise<StudioDoc> {
  return apiRequest('/api/docs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateDocApi(
  docId: string,
  payload: { name?: string; mode?: DocMode; content?: string }
): Promise<StudioDoc> {
  return apiRequest(`/api/docs/${encodeURIComponent(docId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function duplicateDocApi(docId: string): Promise<StudioDoc> {
  return apiRequest(`/api/docs/${encodeURIComponent(docId)}/duplicate`, {
    method: 'POST',
  });
}

export async function deleteDocApi(docId: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/docs/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  });
}

export async function restoreBuiltinsApi(): Promise<{
  docs: StudioDoc[];
  addedCount: number;
}> {
  return apiRequest('/api/docs/restore-builtins', {
    method: 'POST',
  });
}

export async function listDocMessagesApi(docId: string): Promise<ChatTurn[]> {
  return apiRequest(`/api/docs/${encodeURIComponent(docId)}/messages`);
}

export async function clearDocMessagesApi(
  docId: string
): Promise<{ ok: boolean }> {
  return apiRequest(`/api/docs/${encodeURIComponent(docId)}/messages`, {
    method: 'DELETE',
  });
}

// --- Admin Providers & Models ---

export async function adminListProvidersApi(): Promise<AdminProvider[]> {
  return apiRequest('/api/admin/providers');
}

export interface CreateProviderPayload {
  name: string;
  baseUrl: string;
  apiKey: string;
  protocol: ApiProtocol;
  temperature?: number;
  maxRepairRounds?: number;
  enabled?: boolean;
  initialModels?: string[];
}

export interface UpdateProviderPayload {
  name?: string;
  baseUrl?: string;
  apiKey?: string;
  protocol?: ApiProtocol;
  temperature?: number;
  maxRepairRounds?: number;
  enabled?: boolean;
}

export async function adminCreateProviderApi(
  payload: CreateProviderPayload
): Promise<AdminProvider> {
  return apiRequest('/api/admin/providers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminUpdateProviderApi(
  id: number,
  payload: UpdateProviderPayload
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

export async function adminFetchProviderModelsApi(
  id: number
): Promise<{ models: string[] }> {
  return apiRequest(`/api/admin/providers/${id}/fetch-models`, {
    method: 'POST',
  });
}

export async function adminAddModelApi(
  providerId: number,
  payload: {
    modelId: string;
    displayName?: string;
    enabled?: boolean;
    isDefault?: boolean;
  }
): Promise<AdminModel> {
  return apiRequest(`/api/admin/providers/${providerId}/models`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminUpdateModelApi(
  modelRowId: number,
  payload: {
    modelId?: string;
    displayName?: string;
    enabled?: boolean;
    isDefault?: boolean;
  }
): Promise<AdminModel> {
  return apiRequest(`/api/admin/models/${modelRowId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function adminDeleteModelApi(
  modelRowId: number
): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/models/${modelRowId}`, {
    method: 'DELETE',
  });
}

export async function adminTestModelApi(modelRowId: number): Promise<{
  ok: boolean;
  latencyMs: number;
  protocol?: string;
  model?: string;
  sample?: string;
  error?: string;
}> {
  return apiRequest(`/api/admin/models/${modelRowId}/test`, {
    method: 'POST',
  });
}

// --- Admin Prompt & Guardrail Settings ---

export async function adminGetPromptSettingsApi(): Promise<PromptSettings> {
  return apiRequest('/api/admin/prompt-settings');
}

export async function adminUpdatePromptSettingsApi(payload: {
  guardrailEnabled?: boolean;
  extraSystemPrompt?: string;
}): Promise<PromptSettings> {
  return apiRequest('/api/admin/prompt-settings', {
    method: 'PATCH',
    body: JSON.stringify(payload),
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
