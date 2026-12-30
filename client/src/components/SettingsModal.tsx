import React, { useEffect, useState } from 'react';
import { CheckCircle2, Server, X } from 'lucide-react';
import type { LlmSettings, ServerHealth } from '../types';

interface SettingsModalProps {
  open: boolean;
  settings: LlmSettings;
  health: ServerHealth | null;
  onClose: () => void;
  onSave: (next: LlmSettings) => void;
}

const PROVIDER_PRESETS = [
  {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    label: '通义千问 Qwen',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
  },
  {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    label: '清空（走服务端默认）',
    baseUrl: '',
    model: '',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  health,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<LlmSettings>(settings);

  useEffect(() => {
    if (open) setDraft(settings);
  }, [open, settings]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            大模型接口设置（OpenAI 兼容）
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Server status banner */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5">
            <Server className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
            <div className="space-y-1 text-slate-600 dark:text-slate-300">
              {health ? (
                <>
                  <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    后端服务正常 · DSL_SPEC 已加载（{health.dslSpecLength} 字符）
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    服务端默认：{health.defaultModel} @ {health.defaultBaseUrl}（
                    {health.hasDefaultKey ? '已托管 API Key' : '未配置默认 Key'}）
                  </div>
                </>
              ) : (
                <div className="text-amber-600 dark:text-amber-400">
                  暂未连接到 NestJS 后端（/api/health），请确认 server 已启动。
                </div>
              )}
            </div>
          </div>

          {/* Quick Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              快速填充
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PROVIDER_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      baseUrl: p.baseUrl,
                      model: p.model,
                      apiKey: p.baseUrl === '' ? '' : d.apiKey,
                    }))
                  }
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Fields */}
          <div className="space-y-3">
            <div>
              <label className="block mb-1 font-medium text-slate-700 dark:text-slate-300">
                Base URL（留空则使用服务端默认）
              </label>
              <input
                type="text"
                value={draft.baseUrl}
                onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                placeholder={health?.defaultBaseUrl || 'https://api.deepseek.com/v1'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block mb-1 font-medium text-slate-700 dark:text-slate-300">
                Model 名称（留空则使用服务端默认）
              </label>
              <input
                type="text"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                placeholder={health?.defaultModel || 'deepseek-chat'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block mb-1 font-medium text-slate-700 dark:text-slate-300">
                API Key（仅存本机浏览器，留空走服务端托管 Key）
              </label>
              <input
                type="password"
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder="sk-..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block mb-1 font-medium text-slate-700 dark:text-slate-300">
                  报错自动修复最大轮数
                </label>
                <select
                  value={draft.maxRepairRounds}
                  onChange={(e) =>
                    setDraft({ ...draft, maxRepairRounds: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value={0}>0 轮（关闭自动修复）</option>
                  <option value={1}>1 轮</option>
                  <option value={2}>2 轮（推荐）</option>
                  <option value={3}>3 轮</option>
                </select>
              </div>

              <div>
                <label className="block mb-1 font-medium text-slate-700 dark:text-slate-300">
                  Temperature ({draft.temperature})
                </label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={draft.temperature}
                  onChange={(e) =>
                    setDraft({ ...draft, temperature: Number(e.target.value) })
                  }
                  className="w-full mt-2 accent-blue-600"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50/70 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
          >
            保存配置
          </button>
        </div>
      </div>
    </div>
  );
};
