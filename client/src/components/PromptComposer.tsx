import React, { useState } from 'react';
import { Bot, Send, Settings2, Square } from 'lucide-react';
import type { DocMode, PublicModel } from '../types';

interface PromptComposerProps {
  mode: DocMode;
  models: PublicModel[];
  selectedProviderId: number | null;
  includeCurrentSource: boolean;
  isGenerating: boolean;
  isAdmin: boolean;
  onSelectProvider: (id: number) => void;
  onToggleIncludeCurrentSource: (val: boolean) => void;
  onSendPrompt: (prompt: string) => void;
  onStop: () => void;
  onOpenAdmin: () => void;
}

export const PromptComposer: React.FC<PromptComposerProps> = ({
  mode,
  models,
  selectedProviderId,
  includeCurrentSource,
  isGenerating,
  isAdmin,
  onSelectProvider,
  onToggleIncludeCurrentSource,
  onSendPrompt,
  onStop,
  onOpenAdmin,
}) => {
  const [input, setInput] = useState('');

  const hasModels = models.length > 0;
  const activeModelId =
    selectedProviderId && models.some((m) => m.id === selectedProviderId)
      ? selectedProviderId
      : (models.find((m) => m.isDefault)?.id ?? models[0]?.id ?? '');

  const handleSubmit = () => {
    const trimmed = input.trim();
    if (!trimmed || isGenerating || !hasModels) return;
    setInput('');
    onSendPrompt(trimmed);
  };

  return (
    <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/95 px-3 py-2.5">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 shadow-xs focus-within:border-blue-500 dark:focus-within:border-blue-500 transition-colors overflow-hidden">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          rows={4}
          placeholder={
            !hasModels
              ? '管理员尚未配置可用模型，暂无法发送…'
              : includeCurrentSource
                ? `描述你想如何修改当前${mode === 'markdown' ? ' Markdown 技术文档' : '拓扑图'}…（Enter 发送，Shift+Enter 换行）`
                : `描述你想从零生成的${mode === 'markdown' ? ' Markdown 技术文档与拓扑图' : '拓扑图 / 流程图'}…（Enter 发送，Shift+Enter 换行）`
          }
          className="w-full min-h-[96px] max-h-[200px] resize-y px-3.5 pt-3 pb-2 text-sm leading-relaxed bg-transparent text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
        />

        {/* Bottom toolbar: Antigravity / Codex style model picker + controls */}
        <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {/* Model selector */}
            <div className="flex items-center gap-1.5">
              <Bot className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              {hasModels ? (
                <select
                  value={activeModelId}
                  onChange={(e) => onSelectProvider(Number(e.target.value))}
                  disabled={isGenerating}
                  className="text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 px-2 py-1 focus:outline-none focus:border-blue-500 cursor-pointer"
                  title="选择后台已配置的大模型"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {m.isDefault ? ' (默认)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <span>暂无可用模型</span>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 hover:bg-amber-200 cursor-pointer"
                    >
                      <Settings2 className="w-3 h-3" />
                      去后台配置
                    </button>
                  )}
                </div>
              )}
            </div>

            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeCurrentSource}
                onChange={(e) => onToggleIncludeCurrentSource(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>附带当前画布源码（增量改图）</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-[11px] text-slate-400">
              Shift+Enter 换行
            </span>
            {isGenerating ? (
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-medium cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                停止
              </button>
            ) : (
              <button
                type="button"
                disabled={!input.trim() || !hasModels}
                onClick={handleSubmit}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-medium cursor-pointer disabled:cursor-not-allowed shadow-xs"
              >
                <Send className="w-3.5 h-3.5" />
                发送
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
