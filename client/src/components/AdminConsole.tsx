import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  KeyRound,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  adminAddModelApi,
  adminCreateProviderApi,
  adminCreateUserApi,
  adminDeleteModelApi,
  adminDeleteProviderApi,
  adminDeleteUserApi,
  adminFetchProviderModelsApi,
  adminGetPromptSettingsApi,
  adminListProvidersApi,
  adminListUsersApi,
  adminTestModelApi,
  adminUpdateModelApi,
  adminUpdatePromptSettingsApi,
  adminUpdateProviderApi,
  adminUpdateUserApi,
  changePasswordApi,
  type CreateProviderPayload,
} from '../services/api';
import type {
  AdminProvider,
  AdminUser,
  ApiProtocol,
  AuthUser,
  PromptSettings,
  UserRole,
} from '../types';

interface AdminConsoleProps {
  user: AuthUser;
  onBack: () => void;
}

const PROTOCOL_LABELS: Record<ApiProtocol, string> = {
  'openai-chat': 'OpenAI Chat Completions (/chat/completions)',
  'openai-responses': 'OpenAI Responses (/responses)',
};

export const AdminConsole: React.FC<AdminConsoleProps> = ({ user, onBack }) => {
  const [tab, setTab] = useState<'providers' | 'guardrail' | 'users' | 'password'>(
    'providers'
  );

  // Providers state
  const [providers, setProviders] = useState<AdminProvider[]>([]);
  const [loadingProviders, setLoadingProviders] = useState(false);
  const [showCreateProvider, setShowCreateProvider] = useState(false);
  const [createForm, setCreateForm] = useState<CreateProviderPayload>({
    name: '',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    protocol: 'openai-chat',
    temperature: 0.2,
    maxRepairRounds: 2,
    enabled: true,
    initialModels: [],
  });
  const [initialModelInput, setInitialModelInput] = useState('');
  const [savingProvider, setSavingProvider] = useState(false);

  // Per-provider UI states
  const [expandedAdvanced, setExpandedAdvanced] = useState<Record<number, boolean>>({});
  const [editingKeyId, setEditingKeyId] = useState<number | null>(null);
  const [newKeyValue, setNewKeyValue] = useState('');
  const [advancedDrafts, setAdvancedDrafts] = useState<
    Record<
      number,
      {
        name: string;
        baseUrl: string;
        protocol: ApiProtocol;
        temperature: number;
        maxRepairRounds: number;
        enabled: boolean;
      }
    >
  >({});

  // Adding models / Fetching available models
  const [addingModelForProvider, setAddingModelForProvider] = useState<number | null>(
    null
  );
  const [newModelId, setNewModelId] = useState('');
  const [newModelName, setNewModelName] = useState('');

  const [fetchingModelsFor, setFetchingModelsFor] = useState<number | null>(null);
  const [fetchedModels, setFetchedModels] = useState<{
    providerId: number;
    list: string[];
  } | null>(null);
  const [fetchedFilter, setFetchedFilter] = useState('');

  // Testing model connectivity
  const [testingModelId, setTestingModelId] = useState<number | null>(null);
  const [modelTestResults, setModelTestResults] = useState<
    Record<number, { ok: boolean; text: string }>
  >({});

  // Prompt & Guardrail state
  const [promptSettings, setPromptSettings] = useState<PromptSettings | null>(null);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [promptSavedMsg, setPromptSavedMsg] = useState<string | null>(null);

  // Users state
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    username: '',
    password: '',
    role: 'user' as UserRole,
  });
  const [savingUser, setSavingUser] = useState(false);

  // Password state
  const [pwdForm, setPwdForm] = useState({ oldPassword: '', newPassword: '' });
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);

  const [bannerError, setBannerError] = useState<string | null>(null);

  const loadProviders = async () => {
    setLoadingProviders(true);
    try {
      const list = await adminListProvidersApi();
      setProviders(list);
      const drafts: typeof advancedDrafts = {};
      for (const p of list) {
        drafts[p.id] = {
          name: p.name,
          baseUrl: p.baseUrl,
          protocol: p.protocol,
          temperature: p.temperature,
          maxRepairRounds: p.maxRepairRounds,
          enabled: p.enabled,
        };
      }
      setAdvancedDrafts(drafts);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingProviders(false);
    }
  };

  const loadPromptSettings = async () => {
    try {
      setPromptSettings(await adminGetPromptSettingsApi());
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    }
  };

  const loadUsers = async () => {
    setLoadingUsers(true);
    try {
      setUsers(await adminListUsersApi());
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    loadProviders();
    loadPromptSettings();
    loadUsers();
  }, []);

  const handleCreateProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProvider(true);
    setBannerError(null);
    try {
      const initialModels = initialModelInput
        .split(/[,，\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      await adminCreateProviderApi({
        ...createForm,
        initialModels,
      });
      setShowCreateProvider(false);
      setCreateForm({
        name: '',
        baseUrl: '',
        apiKey: '',
        protocol: 'openai-chat',
        temperature: 0.2,
        maxRepairRounds: 2,
        enabled: true,
        initialModels: [],
      });
      setInitialModelInput('');
      await loadProviders();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingProvider(false);
    }
  };

  const handleFetchAvailableModels = async (providerId: number) => {
    setFetchingModelsFor(providerId);
    setBannerError(null);
    try {
      const res = await adminFetchProviderModelsApi(providerId);
      setFetchedModels({ providerId, list: res.models });
      setFetchedFilter('');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    } finally {
      setFetchingModelsFor(null);
    }
  };

  const handleTestModel = async (modelRowId: number) => {
    setTestingModelId(modelRowId);
    try {
      const res = await adminTestModelApi(modelRowId);
      setModelTestResults((prev) => ({
        ...prev,
        [modelRowId]: res.ok
          ? { ok: true, text: `连通正常 (${res.latencyMs}ms)` }
          : { ok: false, text: res.error || '连通测试失败' },
      }));
    } catch (err) {
      setModelTestResults((prev) => ({
        ...prev,
        [modelRowId]: {
          ok: false,
          text: err instanceof Error ? err.message : String(err),
        },
      }));
    } finally {
      setTestingModelId(null);
    }
  };

  const handleSavePromptSettings = async () => {
    if (!promptSettings) return;
    setSavingPrompt(true);
    setBannerError(null);
    setPromptSavedMsg(null);
    try {
      const updated = await adminUpdatePromptSettingsApi({
        guardrailEnabled: promptSettings.guardrailEnabled,
        extraSystemPrompt: promptSettings.extraSystemPrompt,
      });
      setPromptSettings(updated);
      setPromptSavedMsg('安全护栏与系统提示词已保存生效');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    setBannerError(null);
    try {
      await adminCreateUserApi(newUserForm);
      setNewUserForm({ username: '', password: '', role: 'user' });
      await loadUsers();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingUser(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setPwdMsg(null);
    try {
      await changePasswordApi(pwdForm.oldPassword, pwdForm.newPassword);
      setPwdForm({ oldPassword: '', newPassword: '' });
      setPwdMsg('密码已修改成功');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top header */}
      <header className="h-14 shrink-0 px-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回工作台
          </button>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700" />
          <h1 className="text-sm font-semibold">md-topo Studio 管理后台</h1>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          管理员：{user.username}
        </span>
      </header>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left nav */}
        <aside className="w-52 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1">
          <button
            type="button"
            onClick={() => setTab('providers')}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              tab === 'providers'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Bot className="w-4 h-4" />
            模型服务商
          </button>

          <button
            type="button"
            onClick={() => setTab('guardrail')}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              tab === 'guardrail'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            安全护栏与提示词
          </button>

          <button
            type="button"
            onClick={() => setTab('users')}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              tab === 'users'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Users className="w-4 h-4" />
            用户账号管理
          </button>

          <button
            type="button"
            onClick={() => setTab('password')}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              tab === 'password'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            修改管理员密码
          </button>
        </aside>

        {/* Main content */}
        <main className="flex-1 overflow-y-auto p-6">
          <div className="max-w-3xl mx-auto space-y-5">
            {bannerError && (
              <div className="px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                <span>{bannerError}</span>
                <button
                  type="button"
                  onClick={() => setBannerError(null)}
                  className="cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Tab 1: Providers -> Models (Cherry Studio / Codex style) */}
            {tab === 'providers' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold">模型服务商配置</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      按服务商集中托管 API 密钥与协议（支持 OpenAI Chat Completions 与 OpenAI Responses），并在下方挂接可用模型。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateProvider(true);
                      setBannerError(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    添加服务商
                  </button>
                </div>

                {/* New Provider Form */}
                {showCreateProvider && (
                  <form
                    onSubmit={handleCreateProvider}
                    className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">新增自定义服务商</h3>
                      <button
                        type="button"
                        onClick={() => setShowCreateProvider(false)}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block mb-1 font-medium">显示名称</label>
                        <input
                          required
                          type="text"
                          value={createForm.name}
                          onChange={(e) =>
                            setCreateForm({ ...createForm, name: e.target.value })
                          }
                          placeholder="如 mysugoncloud / DeepSeek"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block mb-1 font-medium">API 协议</label>
                        <select
                          value={createForm.protocol}
                          onChange={(e) =>
                            setCreateForm({
                              ...createForm,
                              protocol: e.target.value as ApiProtocol,
                            })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:border-blue-500"
                        >
                          <option value="openai-chat">OpenAI Chat Completions</option>
                          <option value="openai-responses">OpenAI Responses</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block mb-1 font-medium">API 地址</label>
                      <input
                        required
                        type="text"
                        value={createForm.baseUrl}
                        onChange={(e) =>
                          setCreateForm({ ...createForm, baseUrl: e.target.value })
                        }
                        placeholder="https://t.mysugoncloud.com:8765/v1"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block mb-1 font-medium">API 密钥</label>
                      <input
                        required
                        type="password"
                        value={createForm.apiKey}
                        onChange={(e) =>
                          setCreateForm({ ...createForm, apiKey: e.target.value })
                        }
                        placeholder="sk-..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block mb-1 font-medium">
                        初始模型 ID（可选，逗号分隔；保存后也可一键「获取可用模型」）
                      </label>
                      <input
                        type="text"
                        value={initialModelInput}
                        onChange={(e) => setInitialModelInput(e.target.value)}
                        placeholder="如 deepseek-flash, qwen-vl-max"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowCreateProvider(false)}
                        className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        disabled={savingProvider}
                        className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-50 cursor-pointer"
                      >
                        {savingProvider ? '保存中…' : '创建服务商'}
                      </button>
                    </div>
                  </form>
                )}

                {loadingProviders ? (
                  <div className="py-10 text-center text-xs text-slate-400">加载中…</div>
                ) : providers.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                    尚未添加模型服务商，点击右上角「添加服务商」配置你的网关地址与 API 密钥。
                  </div>
                ) : (
                  <div className="space-y-4">
                    {providers.map((p) => {
                      const draft = advancedDrafts[p.id];
                      const isAdvOpen = Boolean(expandedAdvanced[p.id]);
                      const existingModelIds = new Set(p.models.map((m) => m.modelId));

                      return (
                        <div
                          key={p.id}
                          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden"
                        >
                          {/* Provider Header */}
                          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold">{p.name}</span>
                              <span className="text-[11px] px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                                自定义
                              </span>
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  p.enabled ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                                title={p.enabled ? '已启用' : '已停用'}
                              />
                              <span className="text-[11px] text-slate-400">
                                {p.protocol === 'openai-responses'
                                  ? 'OpenAI Responses'
                                  : 'OpenAI Chat'}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={async () => {
                                if (
                                  !window.confirm(
                                    `确定删除服务商「${p.name}」及其下属全部模型吗？`
                                  )
                                )
                                  return;
                                await adminDeleteProviderApi(p.id);
                                await loadProviders();
                              }}
                              className="text-xs text-red-500 hover:text-red-600 cursor-pointer"
                            >
                              删除
                            </button>
                          </div>

                          <div className="p-5 space-y-5 text-xs">
                            {/* API Key row */}
                            <div className="space-y-1.5">
                              <div className="text-slate-500 dark:text-slate-400 font-medium">
                                API 密钥
                              </div>
                              {editingKeyId === p.id ? (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="password"
                                    autoFocus
                                    value={newKeyValue}
                                    onChange={(e) => setNewKeyValue(e.target.value)}
                                    placeholder="输入新的 API 密钥 (sk-...)"
                                    className="flex-1 px-3 py-1.5 rounded-lg border border-blue-400 bg-white dark:bg-slate-800 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!newKeyValue.trim()) return;
                                      await adminUpdateProviderApi(p.id, {
                                        apiKey: newKeyValue.trim(),
                                      });
                                      setEditingKeyId(null);
                                      setNewKeyValue('');
                                      await loadProviders();
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-medium cursor-pointer"
                                  >
                                    保存
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingKeyId(null);
                                      setNewKeyValue('');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                                  >
                                    取消
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2 py-1">
                                  <span className="font-mono text-sm tracking-wide text-slate-700 dark:text-slate-200">
                                    {p.apiKeyMasked || '未配置'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingKeyId(p.id);
                                      setNewKeyValue('');
                                    }}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                    title="更新 API 密钥"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Models list section */}
                            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                              <div className="flex items-center justify-between">
                                <span className="font-medium text-slate-700 dark:text-slate-200">
                                  模型 ({p.models.length})
                                </span>
                                <button
                                  type="button"
                                  disabled={fetchingModelsFor === p.id}
                                  onClick={() => handleFetchAvailableModels(p.id)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                                >
                                  {fetchingModelsFor === p.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <RefreshCw className="w-3.5 h-3.5" />
                                  )}
                                  获取可用模型
                                </button>
                              </div>

                              {/* Fetched models picker drawer */}
                              {fetchedModels?.providerId === p.id && (
                                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <input
                                      type="text"
                                      value={fetchedFilter}
                                      onChange={(e) => setFetchedFilter(e.target.value)}
                                      placeholder={`筛选已拉取的 ${fetchedModels.list.length} 个模型…`}
                                      className="flex-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:border-blue-500"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setFetchedModels(null)}
                                      className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-700/60">
                                    {fetchedModels.list
                                      .filter((id) =>
                                        id
                                          .toLowerCase()
                                          .includes(fetchedFilter.trim().toLowerCase())
                                      )
                                      .map((id) => {
                                        const added = existingModelIds.has(id);
                                        return (
                                          <div
                                            key={id}
                                            className="py-1.5 px-1 flex items-center justify-between gap-2"
                                          >
                                            <span className="font-mono text-xs truncate">
                                              {id}
                                            </span>
                                            {added ? (
                                              <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                                                已添加
                                              </span>
                                            ) : (
                                              <button
                                                type="button"
                                                onClick={async () => {
                                                  await adminAddModelApi(p.id, {
                                                    modelId: id,
                                                    displayName: id,
                                                  });
                                                  await loadProviders();
                                                }}
                                                className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] cursor-pointer"
                                              >
                                                + 添加
                                              </button>
                                            )}
                                          </div>
                                        );
                                      })}
                                  </div>
                                </div>
                              )}

                              {/* Configured models */}
                              <div className="space-y-1.5">
                                {p.models.map((m) => {
                                  const tRes = modelTestResults[m.id];
                                  return (
                                    <div
                                      key={m.id}
                                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col gap-1"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                            {m.displayName}
                                          </span>
                                          <span className="font-mono text-[11px] text-slate-400 truncate">
                                            {m.modelId}
                                          </span>
                                          {m.isDefault && (
                                            <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-medium">
                                              <Star className="w-2.5 h-2.5 fill-current" />
                                              默认
                                            </span>
                                          )}
                                        </div>

                                        <div className="flex items-center gap-1.5 shrink-0">
                                          <button
                                            type="button"
                                            disabled={testingModelId === m.id}
                                            onClick={() => handleTestModel(m.id)}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] cursor-pointer"
                                          >
                                            {testingModelId === m.id ? (
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                            ) : (
                                              <Play className="w-3 h-3" />
                                            )}
                                            测试
                                          </button>

                                          {!m.isDefault && (
                                            <button
                                              type="button"
                                              onClick={async () => {
                                                await adminUpdateModelApi(m.id, {
                                                  isDefault: true,
                                                });
                                                await loadProviders();
                                              }}
                                              className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] cursor-pointer"
                                            >
                                              设为默认
                                            </button>
                                          )}

                                          <button
                                            type="button"
                                            onClick={async () => {
                                              await adminDeleteModelApi(m.id);
                                              await loadProviders();
                                            }}
                                            className="p-1 rounded-md text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                            title="删除模型"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>

                                      {tRes && (
                                        <div
                                          className={`text-[11px] ${
                                            tRes.ok
                                              ? 'text-emerald-600 dark:text-emerald-400'
                                              : 'text-red-600 dark:text-red-400'
                                          }`}
                                        >
                                          {tRes.text}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Inline + Add Model */}
                              {addingModelForProvider === p.id ? (
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={newModelId}
                                    onChange={(e) => setNewModelId(e.target.value)}
                                    placeholder="模型 ID（如 deepseek-flash）"
                                    className="flex-1 min-w-40 px-2.5 py-1.5 rounded-lg border border-blue-400 bg-white dark:bg-slate-800 focus:outline-none"
                                  />
                                  <input
                                    type="text"
                                    value={newModelName}
                                    onChange={(e) => setNewModelName(e.target.value)}
                                    placeholder="前台展示名（选填）"
                                    className="w-40 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!newModelId.trim()) return;
                                      try {
                                        await adminAddModelApi(p.id, {
                                          modelId: newModelId.trim(),
                                          displayName:
                                            newModelName.trim() || newModelId.trim(),
                                        });
                                        setAddingModelForProvider(null);
                                        setNewModelId('');
                                        setNewModelName('');
                                        await loadProviders();
                                      } catch (err) {
                                        setBannerError(
                                          err instanceof Error ? err.message : String(err)
                                        );
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-medium cursor-pointer"
                                  >
                                    添加
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAddingModelForProvider(null);
                                      setNewModelId('');
                                      setNewModelName('');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                                  >
                                    取消
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAddingModelForProvider(p.id);
                                    setNewModelId('');
                                    setNewModelName('');
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  添加模型
                                </button>
                              )}
                            </div>

                            {/* Collapsible Advanced Settings */}
                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedAdvanced((prev) => ({
                                    ...prev,
                                    [p.id]: !prev[p.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              >
                                {isAdvOpen ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                )}
                                高级设置
                              </button>

                              {isAdvOpen && draft && (
                                <div className="mt-3 space-y-3">
                                  <div>
                                    <label className="block mb-1 text-slate-500">
                                      显示名称
                                    </label>
                                    <input
                                      type="text"
                                      value={draft.name}
                                      onChange={(e) =>
                                        setAdvancedDrafts((prev) => ({
                                          ...prev,
                                          [p.id]: { ...draft, name: e.target.value },
                                        }))
                                      }
                                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                    />
                                  </div>

                                  <div>
                                    <label className="block mb-1 text-slate-500">
                                      API 地址
                                    </label>
                                    <input
                                      type="text"
                                      value={draft.baseUrl}
                                      onChange={(e) =>
                                        setAdvancedDrafts((prev) => ({
                                          ...prev,
                                          [p.id]: { ...draft, baseUrl: e.target.value },
                                        }))
                                      }
                                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                    />
                                  </div>

                                  <div>
                                    <label className="block mb-1 text-slate-500">
                                      API 协议
                                    </label>
                                    <select
                                      value={draft.protocol}
                                      onChange={(e) =>
                                        setAdvancedDrafts((prev) => ({
                                          ...prev,
                                          [p.id]: {
                                            ...draft,
                                            protocol: e.target.value as ApiProtocol,
                                          },
                                        }))
                                      }
                                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                    >
                                      {Object.entries(PROTOCOL_LABELS).map(([k, label]) => (
                                        <option key={k} value={k}>
                                          {label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <div className="grid grid-cols-3 gap-3 items-end">
                                    <div>
                                      <label className="block mb-1 text-slate-500">
                                        Temperature
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        max={1.5}
                                        step={0.1}
                                        value={draft.temperature}
                                        onChange={(e) =>
                                          setAdvancedDrafts((prev) => ({
                                            ...prev,
                                            [p.id]: {
                                              ...draft,
                                              temperature: Number(e.target.value),
                                            },
                                          }))
                                        }
                                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                      />
                                    </div>
                                    <div>
                                      <label className="block mb-1 text-slate-500">
                                        语法自动修复轮数
                                      </label>
                                      <select
                                        value={draft.maxRepairRounds}
                                        onChange={(e) =>
                                          setAdvancedDrafts((prev) => ({
                                            ...prev,
                                            [p.id]: {
                                              ...draft,
                                              maxRepairRounds: Number(e.target.value),
                                            },
                                          }))
                                        }
                                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                      >
                                        <option value={0}>0 轮</option>
                                        <option value={1}>1 轮</option>
                                        <option value={2}>2 轮（推荐）</option>
                                        <option value={3}>3 轮</option>
                                      </select>
                                    </div>
                                    <label className="flex items-center gap-2 py-1.5 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={draft.enabled}
                                        onChange={(e) =>
                                          setAdvancedDrafts((prev) => ({
                                            ...prev,
                                            [p.id]: {
                                              ...draft,
                                              enabled: e.target.checked,
                                            },
                                          }))
                                        }
                                      />
                                      <span>启用该服务商</span>
                                    </label>
                                  </div>

                                  <div className="flex justify-end">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await adminUpdateProviderApi(p.id, draft);
                                        await loadProviders();
                                      }}
                                      className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer"
                                    >
                                      保存高级设置
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Security Guardrail & System Prompt */}
            {tab === 'guardrail' && promptSettings && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold">安全护栏与系统提示词</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    服务端为纯只读绘图沙箱（无任何 Shell / 文件 / 数据库工具）；启用护栏后，模型遇到闲聊、越权或服务器命令请求会自动拒答且不触发修复重试。
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
                  <label className="flex items-center gap-2.5 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={promptSettings.guardrailEnabled}
                      onChange={(e) =>
                        setPromptSettings({
                          ...promptSettings,
                          guardrailEnabled: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>开启话题与安全护栏（强烈建议开启，防止无关闲聊消耗 API 额度）</span>
                  </label>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-500">
                      内置安全护栏提示词（服务端锁定）
                    </div>
                    <pre className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[11px] leading-relaxed whitespace-pre-wrap text-slate-600 dark:text-slate-300 font-sans">
                      {promptSettings.builtinGuardrail}
                    </pre>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-medium text-slate-700 dark:text-slate-200">
                      附加业务系统提示词（可选）
                    </label>
                    <p className="text-[11px] text-slate-400">
                      可补充公司内部网络分层命名约定、配色偏好或默认架构规范，将自动拼接到 System Prompt 中。
                    </p>
                    <textarea
                      rows={5}
                      value={promptSettings.extraSystemPrompt}
                      onChange={(e) =>
                        setPromptSettings({
                          ...promptSettings,
                          extraSystemPrompt: e.target.value,
                        })
                      }
                      placeholder="例如：所有政务外网区统一使用 blue 分组，互联网区使用 green 分组，防火墙统一使用 amber 配色…"
                      className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs leading-relaxed focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  {promptSavedMsg && (
                    <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{promptSavedMsg}</span>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingPrompt}
                      onClick={handleSavePromptSettings}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-50 cursor-pointer"
                    >
                      {savingPrompt ? '保存中…' : '保存配置'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Users */}
            {tab === 'users' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold">用户账号管理</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    普通用户仅能使用前台画图工作台并选择后台已启用的模型；管理员可进入后台管理服务商与用户。
                  </p>
                </div>

                <form
                  onSubmit={handleCreateUser}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs"
                >
                  <div>
                    <label className="block mb-1 font-medium">新用户名</label>
                    <input
                      required
                      type="text"
                      value={newUserForm.username}
                      onChange={(e) =>
                        setNewUserForm({ ...newUserForm, username: e.target.value })
                      }
                      placeholder="如 zhangsan"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">初始密码（≥6位）</label>
                    <input
                      required
                      type="password"
                      value={newUserForm.password}
                      onChange={(e) =>
                        setNewUserForm({ ...newUserForm, password: e.target.value })
                      }
                      placeholder="••••••"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">角色</label>
                    <select
                      value={newUserForm.role}
                      onChange={(e) =>
                        setNewUserForm({
                          ...newUserForm,
                          role: e.target.value as UserRole,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="user">普通用户</option>
                      <option value="admin">管理员</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={savingUser}
                    className="py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {savingUser ? '创建中…' : '+ 创建用户'}
                  </button>
                </form>

                {loadingUsers ? (
                  <div className="py-8 text-center text-xs text-slate-400">加载中…</div>
                ) : (
                  <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">用户名</th>
                          <th className="px-4 py-2.5 font-medium">角色</th>
                          <th className="px-4 py-2.5 font-medium">状态</th>
                          <th className="px-4 py-2.5 font-medium text-right">操作</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {users.map((u) => {
                          const isSelf = u.id === user.id;
                          return (
                            <tr key={u.id}>
                              <td className="px-4 py-3 font-medium">
                                {u.username}
                                {isSelf && (
                                  <span className="ml-1.5 text-[10px] text-blue-600 dark:text-blue-400">
                                    (当前)
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                    u.role === 'admin'
                                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {u.role === 'admin' ? '管理员' : '普通用户'}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={
                                    u.enabled
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-red-500'
                                  }
                                >
                                  {u.enabled ? '正常' : '已禁用'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right space-x-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const pwd = window.prompt(
                                      `为用户「${u.username}」设置新密码（至少 6 位）：`
                                    );
                                    if (!pwd) return;
                                    try {
                                      await adminUpdateUserApi(u.id, { password: pwd });
                                      alert('密码已重置');
                                    } catch (err) {
                                      setBannerError(
                                        err instanceof Error ? err.message : String(err)
                                      );
                                    }
                                  }}
                                  className="text-blue-600 hover:underline cursor-pointer"
                                >
                                  重置密码
                                </button>
                                {!isSelf && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await adminUpdateUserApi(u.id, {
                                          enabled: !u.enabled,
                                        });
                                        await loadUsers();
                                      }}
                                      className="text-amber-600 hover:underline cursor-pointer"
                                    >
                                      {u.enabled ? '禁用' : '启用'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (
                                          !window.confirm(`确定删除用户「${u.username}」吗？`)
                                        )
                                          return;
                                        await adminDeleteUserApi(u.id);
                                        await loadUsers();
                                      }}
                                      className="text-red-600 hover:underline cursor-pointer"
                                    >
                                      删除
                                    </button>
                                  </>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Change Password */}
            {tab === 'password' && (
              <div className="max-w-md space-y-4">
                <h2 className="text-base font-semibold">修改当前账号密码</h2>
                <form
                  onSubmit={handleChangePassword}
                  className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
                >
                  <div>
                    <label className="block mb-1 font-medium">原密码</label>
                    <input
                      required
                      type="password"
                      value={pwdForm.oldPassword}
                      onChange={(e) =>
                        setPwdForm({ ...pwdForm, oldPassword: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">新密码（至少 6 位）</label>
                    <input
                      required
                      type="password"
                      value={pwdForm.newPassword}
                      onChange={(e) =>
                        setPwdForm({ ...pwdForm, newPassword: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  {pwdMsg && (
                    <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{pwdMsg}</span>
                    </div>
                  )}
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer"
                  >
                    确认修改
                  </button>
                </form>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
