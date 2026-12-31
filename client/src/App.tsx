import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminConsole } from './components/AdminConsole';
import { AiChatPane } from './components/AiChatPane';
import { DocSidebar } from './components/DocSidebar';
import { LoginView } from './components/LoginView';
import { PreviewPane } from './components/PreviewPane';
import { PromptComposer } from './components/PromptComposer';
import { TopBar } from './components/TopBar';
import { streamGenerateDiagram } from './services/aiClient';
import {
  fetchEnabledModelsApi,
  fetchMeApi,
  getAuthToken,
  setAuthToken,
} from './services/api';
import type {
  AuthUser,
  ChatTurn,
  DocMode,
  ImageAttachment,
  PublicModel,
  StatusEventPayload,
  UiPrefs,
  WorkspaceState,
} from './types';
import {
  copyTextWithFallback,
  downloadPngFromSvg,
  downloadSvgString,
  sanitizeFilename,
} from './utils/export';
import {
  createDoc,
  deleteDoc,
  duplicateDoc,
  getActiveDoc,
  loadUiPrefs,
  loadWorkspace,
  restoreBuiltinDocs,
  saveUiPrefs,
  saveWorkspace,
} from './utils/storage';

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [view, setView] = useState<'studio' | 'admin'>(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'studio'
  );
  const [models, setModels] = useState<PublicModel[]>([]);

  const [workspace, setWorkspace] = useState<WorkspaceState>(() => loadWorkspace());
  const [uiPrefs, setUiPrefs] = useState<UiPrefs>(() => loadUiPrefs());

  const [saveStatus, setSaveStatus] = useState('已存本地');
  const [lastSvg, setLastSvg] = useState('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);

  // AI chat state (per document)
  const [chatsByDoc, setChatsByDoc] = useState<Record<string, ChatTurn[]>>({});
  const [includeCurrentSource, setIncludeCurrentSource] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [liveStatus, setLiveStatus] = useState<StatusEventPayload | null>(null);
  const [liveStreamText, setLiveStreamText] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const saveTimerRef = useRef<number | undefined>(undefined);

  const activeDoc = getActiveDoc(workspace);
  const activeTurns = chatsByDoc[activeDoc.id] ?? [];

  // Sync dark mode class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', uiPrefs.theme === 'dark');
    saveUiPrefs(uiPrefs);
  }, [uiPrefs]);

  // Verify existing JWT on mount
  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    fetchMeApi()
      .then((me) => setUser(me))
      .catch(() => setAuthToken(null))
      .finally(() => setAuthChecked(true));
  }, []);

  // Load enabled models whenever logged in or returning from Admin console
  const refreshModels = useCallback(async () => {
    if (!user) return;
    try {
      const list = await fetchEnabledModelsApi();
      setModels(list);
      setUiPrefs((prev) => {
        if (
          prev.selectedProviderId &&
          list.some((m) => m.id === prev.selectedProviderId)
        ) {
          return prev;
        }
        const def = list.find((m) => m.isDefault) ?? list[0] ?? null;
        return { ...prev, selectedProviderId: def ? def.id : null };
      });
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    if (user && view === 'studio') {
      refreshModels();
    }
  }, [user, view, refreshModels]);

  const openAdmin = () => {
    if (user?.role !== 'admin') return;
    window.history.pushState(null, '', '/admin');
    setView('admin');
  };

  const backToStudio = () => {
    window.history.pushState(null, '', '/');
    setView('studio');
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setModels([]);
    window.history.pushState(null, '', '/');
    setView('studio');
  };

  const persistWorkspaceDebounced = useCallback((next: WorkspaceState) => {
    setSaveStatus('保存中…');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveWorkspace(next);
      setSaveStatus('已存本地');
    }, 220);
  }, []);

  const persistWorkspaceNow = useCallback(
    (next: WorkspaceState, label = '已存本地') => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveWorkspace(next);
      setSaveStatus(label);
    },
    []
  );

  const updateActiveContent = useCallback(
    (nextContent: string, immediate = false) => {
      setWorkspace((prev) => {
        const next: WorkspaceState = {
          ...prev,
          docs: prev.docs.map((d) =>
            d.id === prev.activeId
              ? { ...d, content: nextContent, updatedAt: Date.now() }
              : d
          ),
        };
        if (immediate) {
          persistWorkspaceNow(next, '已更新');
        } else {
          persistWorkspaceDebounced(next);
        }
        return next;
      });
    },
    [persistWorkspaceDebounced, persistWorkspaceNow]
  );

  const handleRenameDoc = (nextName: string) => {
    setWorkspace((prev) => {
      const next: WorkspaceState = {
        ...prev,
        docs: prev.docs.map((d) =>
          d.id === prev.activeId
            ? { ...d, name: nextName, updatedAt: Date.now() }
            : d
        ),
      };
      persistWorkspaceNow(next, '已重命名');
      return next;
    });
  };

  const handleSwitchMode = (mode: DocMode) => {
    if (activeDoc.mode === mode) return;
    setWorkspace((prev) => {
      const next: WorkspaceState = {
        ...prev,
        docs: prev.docs.map((d) =>
          d.id === prev.activeId ? { ...d, mode, updatedAt: Date.now() } : d
        ),
      };
      persistWorkspaceNow(next);
      return next;
    });
  };

  const handleRenderStateChange = useCallback(
    ({ svg, error }: { svg: string; error: string | null }) => {
      setLastSvg(svg);
      setRenderError(error);
    },
    []
  );

  const startResize = (
    target: 'chat' | 'editor',
    startX: number,
    initialWidth: number
  ) => {
    document.body.classList.add('is-resizing');
    const onMove = (e: PointerEvent) => {
      const delta = e.clientX - startX;
      const minW = target === 'chat' ? 240 : 220;
      const maxW = 680;
      const nextW = Math.round(Math.min(maxW, Math.max(minW, initialWidth + delta)));
      setUiPrefs((p) =>
        target === 'chat' ? { ...p, chatWidth: nextW } : { ...p, editorWidth: nextW }
      );
    };
    const onUp = () => {
      document.body.classList.remove('is-resizing');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleSendPrompt = async (
    prompt: string,
    images: ImageAttachment[] = []
  ) => {
    const docId = activeDoc.id;
    const prevSource = activeDoc.content;
    const displayPrompt =
      prompt.trim() ||
      (images.length > 0 ? `请参考这 ${images.length} 张图片照着绘制拓扑图` : '');

    const userTurn: ChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: displayPrompt,
      images: images.length > 0 ? images : undefined,
      timestamp: Date.now(),
    };

    const historyForApi = activeTurns.slice(-8).map((t) => ({
      role: t.role,
      content: t.content,
    }));

    setChatsByDoc((prev) => ({
      ...prev,
      [docId]: [...(prev[docId] ?? []), userTurn],
    }));

    setIsGenerating(true);
    setLiveStatus({
      phase: 'generating',
      round: 0,
      maxRounds: 2,
      message: images.length > 0 ? '正在识别参考图片并生成拓扑图…' : '正在请求模型…',
    });
    setLiveStreamText('');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await streamGenerateDiagram({
        prompt,
        mode: activeDoc.mode,
        providerId: uiPrefs.selectedProviderId,
        currentSource: includeCurrentSource ? prevSource : undefined,
        history: historyForApi,
        images: images.length > 0 ? images : undefined,
        signal: controller.signal,
        onStatus: (s) => setLiveStatus(s),
        onDelta: (chunk) => setLiveStreamText((t) => t + chunk),
      });

      if (!result.refused && result.content) {
        updateActiveContent(result.content, true);
      }

      const assistantTurn: ChatTurn = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content:
          result.explanation ||
          (result.mode === 'dsl'
            ? '已根据你的描述更新拓扑图源码并刷新预览。'
            : '已生成并应用 Markdown 技术文档。'),
        generatedCode: result.refused ? undefined : result.content,
        previousCode: result.refused ? undefined : prevSource,
        mode: result.mode,
        refused: result.refused,
        repaired: result.repaired,
        repairRounds: result.repairRounds,
        valid: result.valid,
        validationIssues: result.validationIssues,
        model: result.model,
        timestamp: Date.now(),
      };

      setChatsByDoc((prev) => ({
        ...prev,
        [docId]: [...(prev[docId] ?? []), assistantTurn],
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errTurn: ChatTurn = {
        id: `e_${Date.now()}`,
        role: 'assistant',
        content: `生成失败：${msg}`,
        timestamp: Date.now(),
      };
      setChatsByDoc((prev) => ({
        ...prev,
        [docId]: [...(prev[docId] ?? []), errTurn],
      }));
    } finally {
      setIsGenerating(false);
      setLiveStatus(null);
      setLiveStreamText('');
      abortRef.current = null;
    }
  };

  const handleCopySvg = async () => {
    if (!lastSvg) return;
    const ok = await copyTextWithFallback(lastSvg);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } else {
      alert('当前环境不支持剪贴板写入，请使用导出 SVG 按钮。');
    }
  };

  const handleDownloadSvg = () => {
    if (!lastSvg) return;
    downloadSvgString(lastSvg, sanitizeFilename(activeDoc.name, activeDoc.id));
  };

  const handleDownloadPng = async () => {
    if (!lastSvg) return;
    setExportingPng(true);
    try {
      await downloadPngFromSvg(
        lastSvg,
        sanitizeFilename(activeDoc.name, activeDoc.id),
        uiPrefs.theme
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    } finally {
      setExportingPng(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-xs text-slate-400">
        正在检查登录状态…
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          if (loggedInUser.role !== 'admin') {
            window.history.replaceState(null, '', '/');
            setView('studio');
          }
        }}
      />
    );
  }

  if (view === 'admin' && user.role === 'admin') {
    return <AdminConsole user={user} onBack={backToStudio} />;
  }

  const hasLeftTopPanes =
    uiPrefs.sidebarOpen || uiPrefs.chatOpen || uiPrefs.editorOpen;

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      <TopBar
        user={user}
        docName={activeDoc.name}
        docMode={activeDoc.mode}
        saveStatus={saveStatus}
        sidebarOpen={uiPrefs.sidebarOpen}
        chatOpen={uiPrefs.chatOpen}
        editorOpen={uiPrefs.editorOpen}
        showPorts={uiPrefs.showPorts}
        theme={uiPrefs.theme}
        hasSvg={Boolean(lastSvg)}
        exportingPng={exportingPng}
        copied={copied}
        onToggleSidebar={() =>
          setUiPrefs((p) => ({ ...p, sidebarOpen: !p.sidebarOpen }))
        }
        onToggleChat={() =>
          setUiPrefs((p) => ({ ...p, chatOpen: !p.chatOpen }))
        }
        onToggleEditor={() =>
          setUiPrefs((p) => ({ ...p, editorOpen: !p.editorOpen }))
        }
        onRenameDoc={handleRenameDoc}
        onSwitchMode={handleSwitchMode}
        onTogglePorts={() =>
          setUiPrefs((p) => ({ ...p, showPorts: !p.showPorts }))
        }
        onToggleTheme={() =>
          setUiPrefs((p) => ({
            ...p,
            theme: p.theme === 'light' ? 'dark' : 'light',
          }))
        }
        onCopySvg={handleCopySvg}
        onDownloadSvg={handleDownloadSvg}
        onDownloadPng={handleDownloadPng}
        onOpenAdmin={openAdmin}
        onLogout={handleLogout}
      />

      <main className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left workbench container: 3 columns on top + full-width taller AI Prompt Composer across the bottom */}
        {hasLeftTopPanes && (
          <div className="flex flex-col shrink-0 min-h-0 border-r border-slate-200 dark:border-slate-800 max-w-[75vw]">
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {uiPrefs.sidebarOpen && (
                <DocSidebar
                  docs={workspace.docs}
                  activeId={activeDoc.id}
                  onSelect={(id) =>
                    setWorkspace((prev) => {
                      const next = { ...prev, activeId: id };
                      persistWorkspaceNow(next);
                      return next;
                    })
                  }
                  onCreate={(mode) =>
                    setWorkspace((prev) => {
                      const next = createDoc(prev, mode);
                      persistWorkspaceNow(next, '已新建');
                      return next;
                    })
                  }
                  onDuplicate={(id) =>
                    setWorkspace((prev) => {
                      const next = duplicateDoc(prev, id);
                      persistWorkspaceNow(next, '已复制');
                      return next;
                    })
                  }
                  onDelete={(id) =>
                    setWorkspace((prev) => {
                      const next = deleteDoc(prev, id);
                      persistWorkspaceNow(next, '已删除');
                      return next;
                    })
                  }
                  onRestoreBuiltins={() =>
                    setWorkspace((prev) => {
                      const { state, addedCount } = restoreBuiltinDocs(prev);
                      if (addedCount > 0) {
                        persistWorkspaceNow(state, `已恢复 ${addedCount} 个示例`);
                      } else {
                        setSaveStatus('内置示例均已存在');
                      }
                      return state;
                    })
                  }
                />
              )}

              {uiPrefs.chatOpen && (
                <>
                  <AiChatPane
                    width={uiPrefs.chatWidth}
                    mode={activeDoc.mode}
                    turns={activeTurns}
                    isGenerating={isGenerating}
                    liveStatus={liveStatus}
                    liveStreamText={liveStreamText}
                    hasModels={models.length > 0}
                    onSendPrompt={handleSendPrompt}
                    onClearChat={() =>
                      setChatsByDoc((prev) => ({ ...prev, [activeDoc.id]: [] }))
                    }
                    onApplyCode={(code) => updateActiveContent(code, true)}
                  />
                  <div
                    onPointerDown={(e) =>
                      startResize('chat', e.clientX, uiPrefs.chatWidth)
                    }
                    onDoubleClick={() =>
                      setUiPrefs((p) => ({ ...p, chatWidth: 320 }))
                    }
                    className="w-1 shrink-0 bg-transparent hover:bg-blue-400/60 cursor-col-resize transition-colors"
                    title="拖动调整 AI 对话宽度，双击恢复默认"
                  />
                </>
              )}

              {uiPrefs.editorOpen && (
                <>
                  <section
                    style={{ width: uiPrefs.editorWidth }}
                    className="shrink-0 flex flex-col bg-white dark:bg-slate-900 min-h-0"
                  >
                    <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 select-none">
                      <span>
                        {activeDoc.mode === 'markdown'
                          ? 'Markdown 源码（内嵌 ```mdtopo）'
                          : 'md-topo 源码（缩进语法）'}
                      </span>
                      <span>Tab 缩进 2 格</span>
                    </div>

                    <textarea
                      value={activeDoc.content}
                      onChange={(e) => updateActiveContent(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Tab') {
                          e.preventDefault();
                          const el = e.currentTarget;
                          const start = el.selectionStart;
                          const end = el.selectionEnd;
                          const nextVal =
                            el.value.slice(0, start) + '  ' + el.value.slice(end);
                          updateActiveContent(nextVal);
                          requestAnimationFrame(() => {
                            el.selectionStart = el.selectionEnd = start + 2;
                          });
                        }
                      }}
                      spellCheck={false}
                      className="flex-1 w-full resize-none p-3.5 font-mono text-[13px] leading-relaxed bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none"
                    />

                    {renderError && (
                      <div className="px-3 py-2 border-t border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-mono whitespace-pre-wrap">
                        {renderError}
                      </div>
                    )}
                  </section>
                  <div
                    onPointerDown={(e) =>
                      startResize('editor', e.clientX, uiPrefs.editorWidth)
                    }
                    onDoubleClick={() =>
                      setUiPrefs((p) => ({ ...p, editorWidth: 340 }))
                    }
                    className="w-1 shrink-0 bg-transparent hover:bg-blue-400/60 cursor-col-resize transition-colors"
                    title="拖动调整源码区宽度，双击恢复默认"
                  />
                </>
              )}
            </div>

            {/* Wide AI Prompt Composer spanning across the bottom of the left 3 panes */}
            {uiPrefs.chatOpen && (
              <PromptComposer
                mode={activeDoc.mode}
                models={models}
                selectedProviderId={uiPrefs.selectedProviderId}
                includeCurrentSource={includeCurrentSource}
                isGenerating={isGenerating}
                isAdmin={user.role === 'admin'}
                onSelectProvider={(id) =>
                  setUiPrefs((p) => ({ ...p, selectedProviderId: id }))
                }
                onToggleIncludeCurrentSource={setIncludeCurrentSource}
                onSendPrompt={handleSendPrompt}
                onStop={() => abortRef.current?.abort()}
                onOpenAdmin={openAdmin}
              />
            )}
          </div>
        )}

        {/* Right Preview Canvas (full height) */}
        <PreviewPane
          docName={activeDoc.name}
          mode={activeDoc.mode}
          source={activeDoc.content}
          theme={uiPrefs.theme}
          showPorts={uiPrefs.showPorts}
          onRenderStateChange={handleRenderStateChange}
        />
      </main>
    </div>
  );
}
