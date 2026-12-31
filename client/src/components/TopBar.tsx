import React, { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileImage,
  LogOut,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  Shield,
  Sparkles,
  Sun,
  Tag,
} from 'lucide-react';
import type { ThemeMode } from 'md-topo';
import type { AuthUser, DocMode, PortsDisplayMode } from '../types';

interface TopBarProps {
  user: AuthUser;
  docName: string;
  docMode: DocMode;
  saveStatus: string;
  sidebarOpen: boolean;
  chatOpen: boolean;
  editorOpen: boolean;
  focusPreview: boolean;
  portsMode: PortsDisplayMode;
  theme: ThemeMode;
  hasSvg: boolean;
  exportingPng: boolean;
  copied: boolean;
  onToggleSidebar: () => void;
  onToggleChat: () => void;
  onToggleEditor: () => void;
  onToggleFocusPreview: () => void;
  onRenameDoc: (nextName: string) => void;
  onSwitchMode: (mode: DocMode) => void;
  onTogglePorts: () => void;
  onToggleTheme: () => void;
  onCopySvg: () => void;
  onDownloadSvg: () => void;
  onDownloadPng: () => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  user,
  docName,
  docMode,
  saveStatus,
  sidebarOpen,
  chatOpen,
  editorOpen,
  focusPreview,
  portsMode,
  theme,
  hasSvg,
  exportingPng,
  copied,
  onToggleSidebar,
  onToggleChat,
  onToggleEditor,
  onToggleFocusPreview,
  onRenameDoc,
  onSwitchMode,
  onTogglePorts,
  onToggleTheme,
  onCopySvg,
  onDownloadSvg,
  onDownloadPng,
  onOpenAdmin,
  onLogout,
}) => {
  const [titleDraft, setTitleDraft] = useState(docName);

  useEffect(() => {
    setTitleDraft(docName);
  }, [docName]);

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(docName);
      return;
    }
    if (trimmed !== docName) {
      onRenameDoc(trimmed);
    }
  };

  const toggleBtnClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
      active
        ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-700'
    }`;

  return (
    <header className="h-13 shrink-0 flex items-center justify-between gap-3 px-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 select-none">
      {/* Left: Brand & Pane Toggles */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-2 mr-1">
          <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold text-xs flex items-center justify-center shadow-sm">
            MT
          </span>
          <div className="hidden sm:flex items-baseline gap-1.5">
            <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
              md-topo Studio
            </span>
          </div>
        </div>

        <button
          type="button"
          className={toggleBtnClass(sidebarOpen)}
          onClick={onToggleSidebar}
          title="展开/收起本地文档列表"
        >
          <PanelLeft className="w-3.5 h-3.5" />
          <span className="hidden md:inline">文档</span>
        </button>

        <button
          type="button"
          className={toggleBtnClass(chatOpen)}
          onClick={onToggleChat}
          title="展开/收起 AI 绘图助手"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden md:inline">AI 助手</span>
        </button>

        <button
          type="button"
          className={toggleBtnClass(!focusPreview && editorOpen)}
          onClick={onToggleEditor}
          title="显示/隐藏源码编辑区"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span className="hidden md:inline">源码</span>
        </button>

        <button
          type="button"
          className={toggleBtnClass(focusPreview)}
          onClick={onToggleFocusPreview}
          title={focusPreview ? '恢复左侧工作区 (Esc)' : '一键收起左侧，全屏看大图'}
        >
          {focusPreview ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
          <span className="hidden lg:inline">{focusPreview ? '展开左侧' : '看大图'}</span>
        </button>
      </div>

      {/* Center: Doc Title + Mode Switch */}
      <div className="flex items-center gap-2 min-w-0 flex-1 justify-center max-w-md">
        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              setTitleDraft(docName);
              e.currentTarget.blur();
            }
          }}
          className="w-32 sm:w-44 px-2.5 py-1 text-xs font-medium rounded-lg border border-transparent hover:border-slate-200 focus:border-blue-400 focus:outline-none bg-transparent text-slate-800 dark:text-slate-100 dark:hover:border-slate-700 truncate"
          title="点击修改文档名称"
        />

        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => onSwitchMode('dsl')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              docMode === 'dsl'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            TOPO
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('markdown')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              docMode === 'markdown'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Markdown
          </button>
        </div>

        <span className="hidden xl:inline text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
          {saveStatus}
        </span>
      </div>

      {/* Right: Display, Export, Admin & User */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className={toggleBtnClass(portsMode !== 'hide')}
          onClick={onTogglePorts}
          title={
            portsMode === 'auto'
              ? '端口标记：跟随源码（尊重 ports: hide / show，点击切为强制显示）'
              : portsMode === 'show'
                ? '端口标记：强制显示（点击切为强制隐藏）'
                : '端口标记：强制隐藏（点击恢复跟随源码）'
          }
        >
          <Tag className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">
            端口:
            {portsMode === 'auto' ? '源码' : portsMode === 'show' ? '开' : '关'}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          title="切换明暗主题"
        >
          {theme === 'light' ? (
            <Sun className="w-3.5 h-3.5 text-amber-500" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-blue-400" />
          )}
        </button>

        <button
          type="button"
          disabled={!hasSvg}
          onClick={onCopySvg}
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          title="复制 SVG 代码"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          disabled={!hasSvg}
          onClick={onDownloadSvg}
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          title="导出 SVG 文件"
        >
          <Download className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          disabled={!hasSvg || exportingPng}
          onClick={onDownloadPng}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed shadow-xs"
          title="导出 2× 高清 PNG"
        >
          <FileImage className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{exportingPng ? '导出中…' : 'PNG'}</span>
        </button>

        <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

        {user.role === 'admin' && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer"
            title="进入管理后台（配置 DeepSeek/模型通道与用户）"
          >
            <Shield className="w-3.5 h-3.5" />
            <span className="hidden md:inline">管理后台</span>
          </button>
        )}

        <span
          className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 max-w-20 truncate px-1"
          title={`当前登录：${user.username} (${user.role})`}
        >
          {user.username}
        </span>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
          title="退出登录"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
