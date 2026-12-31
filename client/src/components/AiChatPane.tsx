import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Sparkles,
  Trash2,
  Undo2,
  Wrench,
} from 'lucide-react';
import type { ChatTurn, DocMode, StatusEventPayload } from '../types';

interface AiChatPaneProps {
  width?: number;
  fillRemaining?: boolean;
  mode: DocMode;
  turns: ChatTurn[];
  isGenerating: boolean;
  liveStatus: StatusEventPayload | null;
  liveStreamText: string;
  hasModels: boolean;
  onSendPrompt: (prompt: string) => void;
  onPolishCurrent: () => void;
  onClearChat: () => void;
  onApplyCode: (code: string) => void;
}

const QUICK_PROMPTS_DSL = [
  '画一个高可用微服务架构图：公网接入 WAF -> 负载均衡 -> 3个业务节点 -> 主从 MySQL + Redis',
  '把当前架构图补充一个独立的监控日志区（Prometheus + Grafana），用虚线连到各服务',
  '画一个订单支付状态流转流程图，包含支付超时关闭和退款回流分支',
];

const QUICK_PROMPTS_MD = [
  '写一份双活容灾架构技术方案，包含核心指标对比表和 1 张双机房拓扑图',
  '基于当前文档补充一节「CI/CD 灰度发布流水线」，附带流程图和回滚策略说明',
];

export const AiChatPane: React.FC<AiChatPaneProps> = ({
  width,
  fillRemaining = false,
  mode,
  turns,
  isGenerating,
  liveStatus,
  liveStreamText,
  hasModels,
  onSendPrompt,
  onPolishCurrent,
  onClearChat,
  onApplyCode,
}) => {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [turns, liveStreamText, liveStatus]);

  const quickPrompts =
    mode === 'markdown' ? QUICK_PROMPTS_MD : QUICK_PROMPTS_DSL;

  return (
    <section
      style={fillRemaining ? undefined : { width }}
      className={`${
        fillRemaining ? 'flex-1 min-w-0' : 'shrink-0 border-r border-slate-200 dark:border-slate-800'
      } flex flex-col bg-white dark:bg-slate-900 min-h-0`}
    >
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-indigo-500" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            AI 对话记录
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
            {mode === 'markdown' ? 'Markdown' : 'TOPO'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {mode === 'dsl' && hasModels && (
            <button
              type="button"
              disabled={isGenerating}
              onClick={onPolishCurrent}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 disabled:opacity-40 text-[11px] font-medium cursor-pointer"
              title="把当前画布渲染成品图与几何体检报告发给模型，让 AI 审图美化布局"
            >
              <Sparkles className="w-3 h-3" />
              看图美化
            </button>
          )}

          {turns.length > 0 && (
            <button
              type="button"
              disabled={isGenerating}
              onClick={onClearChat}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-red-500 disabled:opacity-40 cursor-pointer"
              title="清空当前对话上下文"
            >
              <Trash2 className="w-3 h-3" />
              清空
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-3">
        {turns.length === 0 && !isGenerating && (
          <div className="space-y-3 pt-1">
            <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              在下方宽幅输入框中用自然语言描述需求并选择模型。AI 会严格遵循{' '}
              <code className="px-1 py-0.5 rounded bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300">
                DSL_SPEC.md
              </code>
              ，并在后台自动校验语法与报错自修复。
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                快捷示例：
              </div>
              {quickPrompts.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  disabled={!hasModels}
                  onClick={() => onSendPrompt(p)}
                  className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 disabled:opacity-50 text-xs text-slate-600 dark:text-slate-300 transition-colors cursor-pointer disabled:cursor-not-allowed leading-relaxed"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`flex flex-col ${
              turn.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`max-w-[94%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                turn.role === 'user'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700/70'
              }`}
            >
              {turn.images && turn.images.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {turn.images.map((img) => (
                    <img
                      key={img.id}
                      src={img.dataUrl}
                      alt={img.name}
                      className="w-20 h-20 object-cover rounded-lg border border-white/30 bg-slate-900/20"
                    />
                  ))}
                </div>
              )}
              {turn.content}

              {turn.role === 'assistant' && turn.generatedCode !== undefined && (
                <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {turn.valid ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {turn.repaired
                          ? `自动修复通过 (${turn.repairRounds} 轮)`
                          : '语法校验通过'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        仍有语法错误，请手动微调
                      </span>
                    )}
                    {turn.model && (
                      <span className="text-slate-400 dark:text-slate-500">
                        · {turn.model}
                      </span>
                    )}
                  </div>

                  {turn.validationIssues && turn.validationIssues.length > 0 && (
                    <div className="p-2 rounded bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-[11px] font-mono">
                      {turn.validationIssues.map((iss, idx) => (
                        <div key={idx}>
                          {iss.line ? `L${iss.line}: ` : ''}
                          {iss.message}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onApplyCode(turn.generatedCode!)}
                      className="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium cursor-pointer"
                    >
                      重新应用到画布
                    </button>
                    {turn.previousCode !== undefined && (
                      <button
                        type="button"
                        onClick={() => onApplyCode(turn.previousCode!)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[11px] cursor-pointer"
                      >
                        <Undo2 className="w-3 h-3" />
                        回滚上一版
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {/* Live streaming / repair status */}
        {isGenerating && (
          <div className="rounded-xl p-3 bg-slate-50 dark:bg-slate-800/80 border border-indigo-200 dark:border-indigo-900/60 space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              {liveStatus?.phase === 'repairing' ? (
                <Wrench className="w-3.5 h-3.5 animate-pulse" />
              ) : (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              )}
              <span>{liveStatus?.message || '正在连接模型…'}</span>
            </div>

            {liveStreamText && (
              <pre className="max-h-40 overflow-y-auto p-2 rounded-lg bg-slate-900 text-slate-200 text-[11px] font-mono whitespace-pre-wrap break-all">
                {liveStreamText}
              </pre>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
