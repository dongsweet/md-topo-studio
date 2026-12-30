import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  KeyRound,
  Loader2,
  Pencil,
  Play,
  Plus,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  adminCreateProviderApi,
  adminCreateUserApi,
  adminDeleteProviderApi,
  adminDeleteUserApi,
  adminListProvidersApi,
  adminListUsersApi,
  adminTestProviderApi,
  adminUpdateProviderApi,
  adminUpdateUserApi,
  changePasswordApi,
  type ProviderPayload,
} from '../services/api';
import type { AdminProvider, AdminUser, AuthUser, UserRole } from '../types';

interface AdminConsoleProps {
  user: AuthUser;
  onBack: () => void;
}

const PROVIDER_TEMPLATES = [
  {
    label: 'DeepSeek Chat',
    name: 'DeepSeek-V3',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    label: 'DeepSeek Reasoner',
    name: 'DeepSeek-R1',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-reasoner',
  },
  {
    label: '通义千问 Qwen',
    name: 'Qwen-Plus',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
  },
  {
    label: 'OpenAI GPT-4o',
    name: 'GPT-4o',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o',
  },
];

export const AdminConsole: React.FC<AdminConsoleProps> = ({ user, onBack }) => {
  const [tab, setTab] = useState<'providers' | 'users' | 'password'>('providers');

  // Providers state
  const [providers, setProviders] = useState<AdminProvider[]>([]);
  const [loadingProviders, setLoadingProviders] = useState(false);
  const [editingProvider, setEditingProvider] = useState<AdminProvider | null>(null);
  const [showProviderForm, setShowProviderForm] = useState(false);
  const [pForm, setPForm] = useState<ProviderPayload>({
    name: '',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    apiKey: '',
    temperature: 0.2,
    maxRepairRounds: 2,
    enabled: true,
    isDefault: false,
  });
  const [savingProvider, setSavingProvider] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [testResults, setTestResults] = useState<
    Record<number, { ok: boolean; text: string }>
  >({});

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
      setProviders(await adminListProvidersApi());
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingProviders(false);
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
    loadUsers();
  }, []);

  const openCreateProvider = () => {
    setEditingProvider(null);
    setPForm({
      name: '',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      apiKey: '',
      temperature: 0.2,
      maxRepairRounds: 2,
      enabled: true,
      isDefault: providers.length === 0,
    });
    setShowProviderForm(true);
    setBannerError(null);
  };

  const openEditProvider = (p: AdminProvider) => {
    setEditingProvider(p);
    setPForm({
      name: p.name,
      baseUrl: p.baseUrl,
      model: p.model,
      apiKey: '',
      temperature: p.temperature,
      maxRepairRounds: p.maxRepairRounds,
      enabled: p.enabled,
      isDefault: p.isDefault,
    });
    setShowProviderForm(true);
    setBannerError(null);
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProvider(true);
    setBannerError(null);
    try {
      if (editingProvider) {
        await adminUpdateProviderApi(editingProvider.id, pForm);
      } else {
        await adminCreateProviderApi(pForm);
      }
      setShowProviderForm(false);
      await loadProviders();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingProvider(false);
    }
  };

  const handleTestProvider = async (id: number) => {
    setTestingId(id);
    try {
      const res = await adminTestProviderApi(id);
      setTestResults((prev) => ({
        ...prev,
        [id]: res.ok
          ? { ok: true, text: `连通正常 (${res.latencyMs}ms)` }
          : { ok: false, text: res.error || '连通测试失败' },
      }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [id]: {
          ok: false,
          text: err instanceof Error ? err.message : String(err),
        },
      }));
    } finally {
      setTestingId(null);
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
            模型通道管理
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
          <div className="max-w-4xl mx-auto space-y-5">
            {bannerError && (
              <div className="px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
                <span>{bannerError}</span>
                <button
                  type="button"
                  onClick={() => setBannerError(null)}
                  className="cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Tab 1: Providers */}
            {tab === 'providers' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold">模型通道管理</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      API Key 仅保存在服务端 PostgreSQL，前台用户只能在对话框下方下拉选择已启用的模型。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openCreateProvider}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    新增模型
                  </button>
                </div>

                {showProviderForm && (
                  <form
                    onSubmit={handleSaveProvider}
                    className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">
                        {editingProvider ? `编辑模型：${editingProvider.name}` : '新增模型通道'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowProviderForm(false)}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {!editingProvider && (
                      <div className="flex flex-wrap gap-1.5">
                        {PROVIDER_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.label}
                            type="button"
                            onClick={() =>
                              setPForm((f) => ({
                                ...f,
                                name: tpl.name,
                                baseUrl: tpl.baseUrl,
                                model: tpl.model,
                              }))
                            }
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-400 bg-slate-50 dark:bg-slate-800 cursor-pointer"
                          >
                            {tpl.label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block mb-1 font-medium">显示名称（前台可见）</label>
                        <input
                          required
                          type="text"
                          value={pForm.name}
                          onChange={(e) => setPForm({ ...pForm, name: e.target.value })}
                          placeholder="如 DeepSeek-V3"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block mb-1 font-medium">Model ID</label>
                        <input
                          required
                          type="text"
                          value={pForm.model}
                          onChange={(e) => setPForm({ ...pForm, model: e.target.value })}
                          placeholder="如 deepseek-chat"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block mb-1 font-medium">OpenAI 兼容 Base URL</label>
                      <input
                        required
                        type="text"
                        value={pForm.baseUrl}
                        onChange={(e) => setPForm({ ...pForm, baseUrl: e.target.value })}
                        placeholder="https://api.deepseek.com/v1"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block mb-1 font-medium">
                        API Key {editingProvider ? '（留空则保持原 Key 不变）' : ''}
                      </label>
                      <input
                        required={!editingProvider}
                        type="password"
                        value={pForm.apiKey || ''}
                        onChange={(e) => setPForm({ ...pForm, apiKey: e.target.value })}
                        placeholder={
                          editingProvider
                            ? `当前已保存：${editingProvider.apiKeyMasked}`
                            : 'sk-...'
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
                      <div>
                        <label className="block mb-1 font-medium">Temperature</label>
                        <input
                          type="number"
                          min={0}
                          max={1.5}
                          step={0.1}
                          value={pForm.temperature}
                          onChange={(e) =>
                            setPForm({ ...pForm, temperature: Number(e.target.value) })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block mb-1 font-medium">自动修复轮数</label>
                        <select
                          value={pForm.maxRepairRounds}
                          onChange={(e) =>
                            setPForm({
                              ...pForm,
                              maxRepairRounds: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value={0}>0 轮</option>
                          <option value={1}>1 轮</option>
                          <option value={2}>2 轮（推荐）</option>
                          <option value={3}>3 轮</option>
                        </select>
                      </div>
                      <label className="flex items-center gap-2 py-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pForm.enabled !== false}
                          onChange={(e) =>
                            setPForm({ ...pForm, enabled: e.target.checked })
                          }
                        />
                        <span>前台启用</span>
                      </label>
                      <label className="flex items-center gap-2 py-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(pForm.isDefault)}
                          onChange={(e) =>
                            setPForm({ ...pForm, isDefault: e.target.checked })
                          }
                        />
                        <span>设为默认</span>
                      </label>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowProviderForm(false)}
                        className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        disabled={savingProvider}
                        className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-50 cursor-pointer"
                      >
                        {savingProvider ? '保存中…' : '保存模型'}
                      </button>
                    </div>
                  </form>
                )}

                {loadingProviders ? (
                  <div className="py-10 text-center text-xs text-slate-400">加载中…</div>
                ) : providers.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                    尚未配置任何模型通道，点击右上角「新增模型」添加 DeepSeek / Qwen 等接口。
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {providers.map((p) => {
                      const testRes = testResults[p.id];
                      return (
                        <div
                          key={p.id}
                          className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm">{p.name}</span>
                              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {p.model}
                              </span>
                              {p.isDefault && (
                                <span className="inline-flex items-center gap-0.5 text-[11px] px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-medium">
                                  <Star className="w-3 h-3 fill-current" />
                                  默认
                                </span>
                              )}
                              <span
                                className={`text-[11px] px-2 py-0.5 rounded font-medium ${
                                  p.enabled
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                }`}
                              >
                                {p.enabled ? '已启用' : '已停用'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {p.baseUrl} · Key: <span className="font-mono">{p.apiKeyMasked}</span> ·
                              自动修复 {p.maxRepairRounds} 轮
                            </div>
                            {testRes && (
                              <div
                                className={`text-[11px] ${
                                  testRes.ok
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {testRes.text}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={testingId === p.id}
                              onClick={() => handleTestProvider(p.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {testingId === p.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                              测试
                            </button>
                            {!p.isDefault && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await adminUpdateProviderApi(p.id, { isDefault: true });
                                  await loadProviders();
                                }}
                                className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                设为默认
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditProvider(p)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              title="编辑"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`确定删除模型「${p.name}」吗？`)) return;
                                await adminDeleteProviderApi(p.id);
                                await loadProviders();
                              }}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                              title="删除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Users */}
            {tab === 'users' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold">用户账号管理</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    普通用户仅能使用前台画图工作台并选择后台已启用的模型；管理员可进入后台管理模型与用户。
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

            {/* Tab 3: Change Password */}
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
