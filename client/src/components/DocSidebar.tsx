import React from 'react';
import {
  CopyPlus,
  FileCode2,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { DocMode, StudioDoc } from '../types';

interface DocSidebarProps {
  docs: StudioDoc[];
  activeId: string;
  generatingDocIds: Set<string>;
  onSelect: (id: string) => void;
  onCreate: (mode: DocMode) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onRestoreBuiltins: () => void;
}

export const DocSidebar: React.FC<DocSidebarProps> = ({
  docs,
  activeId,
  generatingDocIds,
  onSelect,
  onCreate,
  onDuplicate,
  onDelete,
  onRestoreBuiltins,
}) => {
  return (
    <aside className="w-56 shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 select-none">
      <div className="px-3 py-2.5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          云端文档
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onCreate('dsl')}
            className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
            title="新建 md-topo 拓扑图"
          >
            <Plus className="w-3 h-3" />
            TOPO
          </button>
          <button
            type="button"
            onClick={() => onCreate('markdown')}
            className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            title="新建 Markdown 文档"
          >
            <Plus className="w-3 h-3" />
            MD
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {docs.map((doc) => {
          const isActive = doc.id === activeId;
          const isDocGenerating = generatingDocIds.has(doc.id);
          return (
            <div
              key={doc.id}
              onClick={() => onSelect(doc.id)}
              className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {isDocGenerating ? (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 text-indigo-500 animate-spin" />
                ) : doc.mode === 'markdown' ? (
                  <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <FileCode2 className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                )}
                <span className="text-xs truncate" title={doc.name}>
                  {doc.name}
                </span>
                {typeof doc.messageCount === 'number' && doc.messageCount > 0 && (
                  <span
                    className="inline-flex items-center gap-0.5 text-[10px] px-1 py-0.2 rounded bg-slate-200/80 dark:bg-slate-700/80 text-slate-500 dark:text-slate-300 shrink-0"
                    title={`已保存 ${doc.messageCount} 条对话消息`}
                  >
                    <MessageSquare className="w-2.5 h-2.5" />
                    {doc.messageCount}
                  </span>
                )}
              </div>

              <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicate(doc.id);
                  }}
                  className="p-1 rounded hover:bg-slate-300/70 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-pointer"
                  title="复制副本"
                >
                  <CopyPlus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.confirm(`确定删除「${doc.name}」吗？`)) {
                      onDelete(doc.id);
                    }
                  }}
                  className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950 text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 cursor-pointer"
                  title="删除文档"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>{docs.length} 份文档</span>
        <button
          type="button"
          onClick={onRestoreBuiltins}
          className="inline-flex items-center gap-1 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
          title="补回内置示例（不覆盖你的文档）"
        >
          <RotateCcw className="w-3 h-3" />
          恢复示例
        </button>
      </div>
    </aside>
  );
};
