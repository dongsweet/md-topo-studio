import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderMdTopo } from 'md-topo';
import { AdminConsole } from './components/AdminConsole';
import { AiChatPane } from './components/AiChatPane';
import { DocSidebar } from './components/DocSidebar';
import { LoginView } from './components/LoginView';
import { PreviewPane } from './components/PreviewPane';
import { PromptComposer } from './components/PromptComposer';
import { TopBar } from './components/TopBar';
import {
  streamGenerateDiagram,
  streamPolishDiagram,
} from './services/aiClient';
import {
  clearDocMessagesApi,
  createDocApi,
  deleteDocApi,
  duplicateDocApi,
  fetchEnabledModelsApi,
  fetchMeApi,
  getAuthToken,
  listDocMessagesApi,
  listDocsApi,
  restoreBuiltinsApi,
  setAuthToken,
  updateDocApi,
} from './services/api';
import type {
  AuthUser,
  ChatTurn,
  DocMode,
  ImageAttachment,
  PublicModel,
  StatusEventPayload,
  StudioDoc,
  UiPrefs,
} from './types';
import {
  copyTextWithFallback,
  downloadPngFromSvg,
  downloadSvgString,
  sanitizeFilename,
  svgToPngDataUrl,
} from './utils/export';
import { PRESETS } from './utils/presets';
import { loadUiPrefs, saveUiPrefs } from './utils/storage';

const LAST_ACTIVE_DOC_KEY = 'md-topo-studio.last-doc.v1';
const LEGACY_WORKSPACE_KEY = 'md-topo-studio.workspace.v1';

interface DocGenerationState {
  status: StatusEventPayload | null;
  streamText: string;
}

function getLastActiveDocId(userId: number): string | null {
  try {
    return window.localStorage.getItem(`${LAST_ACTIVE_DOC_KEY}.${userId}`);
  } catch {
    return null;
  }
}

function saveLastActiveDocId(userId: number, id: string): void {
  try {
    window.localStorage.setItem(`${LAST_ACTIVE_DOC_KEY}.${userId}`, id);
  } catch {
    // ignore
  }
}

/** One-time automatic migration of any custom/modified legacy localStorage docs into PostgreSQL */
async function migrateLegacyLocalDocsIfNeeded(
  userId: number,
  cloudDocs: StudioDoc[]
): Promise<StudioDoc[]> {
  const flagKey = `md-topo-studio.legacy-migrated.v1.${userId}`;
  try {
    if (window.localStorage.getItem(flagKey) === '1') return cloudDocs;
    const raw = window.localStorage.getItem(LEGACY_WORKSPACE_KEY);
    if (!raw) {
      window.localStorage.setItem(flagKey, '1');
      return cloudDocs;
    }

    const parsed = JSON.parse(raw) as { docs?: StudioDoc[] };
    if (!Array.isArray(parsed.docs) || parsed.docs.length === 0) {
      window.localStorage.setItem(flagKey, '1');
      return cloudDocs;
    }

    const presetContents = new Set(PRESETS.map((p) => p.content.trim()));
    const cloudContents = new Set(cloudDocs.map((d) => d.content.trim()));

    const toImport = parsed.docs.filter((d) => {
      const trimmed = d.content?.trim();
      if (!trimmed) return false;
      if (cloudContents.has(trimmed)) return false;
      if (d.builtinId && presetContents.has(trimmed)) return false;
      return true;
    });

    const imported: StudioDoc[] = [];
    for (const oldDoc of toImport) {
      try {
        const created = await createDocApi({
          name: oldDoc.name || '迁移的本地文档',
          mode: oldDoc.mode === 'markdown' ? 'markdown' : 'dsl',
          content: oldDoc.content,
        });
        imported.push(created);
      } catch {
        // ignore single failure
      }
    }

    window.localStorage.setItem(flagKey, '1');
    return imported.length > 0 ? [...imported, ...cloudDocs] : cloudDocs;
  } catch {
    return cloudDocs;
  }
}

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [view, setView] = useState<'studio' | 'admin'>(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'studio'
  );
  const [models, setModels] = useState<PublicModel[]>([]);

  const [docs, setDocs] = useState<StudioDoc[]>([]);
  const [activeDocId, setActiveDocId] = useState<string>('');
  const [docsLoading, setDocsLoading] = useState(false);

  const [uiPrefs, setUiPrefs] = useState<UiPrefs>(() => loadUiPrefs());
  const [focusPreview, setFocusPreview] = useState(false);

  const [saveStatus, setSaveStatus] = useState('已存云端');
  const [lastSvg, setLastSvg] = useState('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);

  // Per-document AI chat & generation state (completely isolated between docs!)
  const [chatsByDoc, setChatsByDoc] = useState<Record<string, ChatTurn[]>>({});
  const [generatingByDoc, setGeneratingByDoc] = useState<
    Record<string, DocGenerationState>
  >({});
  const [includeCurrentSource, setIncludeCurrentSource] = useState(true);

  const abortByDocRef = useRef<Record<string, AbortController>>({});
  const generatingIdsRef = useRef<Set<string>>(new Set());
  const saveTimerRef = useRef<number | undefined>(undefined);
  const pendingSaveRef = useRef<{ docId: string; content: string } | null>(null);

  const activeDoc = docs.find((d) => d.id === activeDocId) ?? docs[0] ?? null;
  const activeTurns = activeDoc ? (chatsByDoc[activeDoc.id] ?? []) : [];
  const activeGenState = activeDoc ? generatingByDoc[activeDoc.id] : undefined;
  const isActiveGenerating = Boolean(activeGenState);

  const generatingDocIds = useMemo(
    () => new Set(Object.keys(generatingByDoc)),
    [generatingByDoc]
  );

  // Sync dark mode class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', uiPrefs.theme === 'dark');
    saveUiPrefs(uiPrefs);
  }, [uiPrefs]);

  // Press Escape to exit full-screen preview focus mode
  useEffect(() => {
    if (!focusPreview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFocusPreview(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusPreview]);

  // Flush any pending unsaved document edits immediately
  const flushPendingSave = useCallback(async (useKeepalive = false) => {
    const pending = pendingSaveRef.current;
    if (!pending) return;
    pendingSaveRef.current = null;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = undefined;
    }

    if (useKeepalive) {
      const token = getAuthToken();
      try {
        fetch(`/api/docs/${encodeURIComponent(pending.docId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ content: pending.content }),
          keepalive: true,
        });
      } catch {
        // ignore
      }
      return;
    }

    setSaveStatus('保存中…');
    try {
      await updateDocApi(pending.docId, { content: pending.content });
      setSaveStatus('已存云端');
    } catch {
      setSaveStatus('保存失败');
    }
  }, []);

  // Flush pending edits when user closes or refreshes tab
  useEffect(() => {
    const onUnload = () => {
      void flushPendingSave(true);
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [flushPendingSave]);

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

  // Load user's cloud documents when logged in (+ migrate legacy localStorage docs once)
  const loadUserDocs = useCallback(async () => {
    if (!user) return;
    setDocsLoading(true);
    try {
      const cloudList = await listDocsApi();
      const mergedList = await migrateLegacyLocalDocsIfNeeded(user.id, cloudList);
      setDocs(mergedList);
      const savedId = getLastActiveDocId(user.id);
      const targetId =
        savedId && mergedList.some((d) => d.id === savedId)
          ? savedId
          : (mergedList[0]?.id ?? '');
      setActiveDocId(targetId);
      if (targetId) saveLastActiveDocId(user.id, targetId);
    } catch (err) {
      setSaveStatus(
        `加载文档失败：${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setDocsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadUserDocs();
    }
  }, [user, loadUserDocs]);

  // Load persisted chat history for active document whenever activeDocId changes
  useEffect(() => {
    if (!user || !activeDocId) return;
    // Do not clobber optimistic turns while this specific document is actively generating
    if (generatingIdsRef.current.has(activeDocId)) return;

    let cancelled = false;
    listDocMessagesApi(activeDocId)
      .then((turns) => {
        if (cancelled || generatingIdsRef.current.has(activeDocId)) return;
        setChatsByDoc((prev) => ({ ...prev, [activeDocId]: turns }));
        setDocs((prev) =>
          prev.map((d) =>
            d.id === activeDocId ? { ...d, messageCount: turns.length } : d
          )
        );
      })
      .catch(() => {
        // ignore fetch errors
      });
    return () => {
      cancelled = true;
    };
  }, [user, activeDocId]);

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
    void flushPendingSave();
    window.history.pushState(null, '', '/admin');
    setView('admin');
  };

  const backToStudio = () => {
    window.history.pushState(null, '', '/');
    setView('studio');
  };

  const handleLogout = () => {
    void flushPendingSave(true);
    Object.values(abortByDocRef.current).forEach((c) => c.abort());
    abortByDocRef.current = {};
    generatingIdsRef.current.clear();
    setGeneratingByDoc({});
    setAuthToken(null);
    setUser(null);
    setModels([]);
    setDocs([]);
    setActiveDocId('');
    setChatsByDoc({});
    window.history.pushState(null, '', '/');
    setView('studio');
  };

  const selectDoc = (id: string) => {
    if (id === activeDocId) return;
    void flushPendingSave();
    setActiveDocId(id);
    if (user) saveLastActiveDocId(user.id, id);
  };

  const persistDocPatchDebounced = useCallback(
    (docId: string, content: string) => {
      pendingSaveRef.current = { docId, content };
      setSaveStatus('保存中…');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        const current = pendingSaveRef.current;
        if (!current || current.docId !== docId) return;
        pendingSaveRef.current = null;
        saveTimerRef.current = undefined;
        try {
          await updateDocApi(docId, { content: current.content });
          setSaveStatus('已存云端');
        } catch {
          setSaveStatus('保存失败');
        }
      }, 350);
    },
    []
  );

  const persistDocPatchNow = useCallback(
    async (
      docId: string,
      patch: { name?: string; mode?: DocMode; content?: string },
      label = '已存云端'
    ) => {
      if (pendingSaveRef.current?.docId === docId) {
        pendingSaveRef.current = null;
      }
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = undefined;
      }
      setSaveStatus('保存中…');
      try {
        await updateDocApi(docId, patch);
        setSaveStatus(label);
      } catch {
        setSaveStatus('保存失败');
      }
    },
    []
  );

  const updateActiveContent = useCallback(
    (nextContent: string, immediate = false) => {
      if (!activeDoc) return;
      const docId = activeDoc.id;
      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId ? { ...d, content: nextContent, updatedAt: Date.now() } : d
        )
      );
      if (immediate) {
        void persistDocPatchNow(docId, { content: nextContent }, '已更新云端');
      } else {
        persistDocPatchDebounced(docId, nextContent);
      }
    },
    [activeDoc, persistDocPatchDebounced, persistDocPatchNow]
  );

  const handleRenameDoc = (nextName: string) => {
    if (!activeDoc) return;
    const docId = activeDoc.id;
    setDocs((prev) =>
      prev.map((d) =>
        d.id === docId ? { ...d, name: nextName, updatedAt: Date.now() } : d
      )
    );
    void persistDocPatchNow(docId, { name: nextName }, '已重命名');
  };

  const handleSwitchMode = (mode: DocMode) => {
    if (!activeDoc || activeDoc.mode === mode) return;
    const docId = activeDoc.id;
    setDocs((prev) =>
      prev.map((d) =>
        d.id === docId ? { ...d, mode, updatedAt: Date.now() } : d
      )
    );
    void persistDocPatchNow(docId, { mode }, '已切换模式');
  };

  const handleCreateDoc = async (mode: DocMode) => {
    await flushPendingSave();
    try {
      const created = await createDocApi({ mode });
      setDocs((prev) => [{ ...created, messageCount: 0 }, ...prev]);
      setActiveDocId(created.id);
      if (user) saveLastActiveDocId(user.id, created.id);
      setChatsByDoc((prev) => ({ ...prev, [created.id]: [] }));
      setSaveStatus('已新建');
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDuplicateDoc = async (id: string) => {
    await flushPendingSave();
    try {
      const copy = await duplicateDocApi(id);
      setDocs((prev) => {
        const idx = prev.findIndex((d) => d.id === id);
        const next = [...prev];
        next.splice(idx + 1, 0, { ...copy, messageCount: 0 });
        return next;
      });
      setActiveDocId(copy.id);
      if (user) saveLastActiveDocId(user.id, copy.id);
      setChatsByDoc((prev) => ({ ...prev, [copy.id]: [] }));
      setSaveStatus('已复制');
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteDoc = async (id: string) => {
    abortByDocRef.current[id]?.abort();
    delete abortByDocRef.current[id];
    generatingIdsRef.current.delete(id);
    setGeneratingByDoc((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

    if (pendingSaveRef.current?.docId === id) {
      pendingSaveRef.current = null;
    }
    try {
      await deleteDocApi(id);
      const remaining = docs.filter((d) => d.id !== id);
      if (remaining.length === 0) {
        await loadUserDocs();
      } else {
        setDocs(remaining);
        if (activeDocId === id) {
          setActiveDocId(remaining[0].id);
          if (user) saveLastActiveDocId(user.id, remaining[0].id);
        }
      }
      setChatsByDoc((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setSaveStatus('已删除');
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRestoreBuiltins = async () => {
    try {
      const { docs: nextDocs, addedCount } = await restoreBuiltinsApi();
      setDocs(nextDocs);
      if (addedCount > 0) {
        setSaveStatus(`已恢复 ${addedCount} 个示例`);
      } else {
        setSaveStatus('内置示例均已存在');
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClearChat = async () => {
    if (!activeDoc) return;
    const docId = activeDoc.id;
    try {
      await clearDocMessagesApi(docId);
      setChatsByDoc((prev) => ({ ...prev, [docId]: [] }));
      setDocs((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, messageCount: 0 } : d))
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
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
    if (!activeDoc) return;
    const docId = activeDoc.id;
    if (generatingIdsRef.current.has(docId)) return;

    await flushPendingSave();
    const prevSource = activeDoc.content;
    const docMode = activeDoc.mode;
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

    const historyForApi = (chatsByDoc[docId] ?? []).slice(-8).map((t) => ({
      role: t.role,
      content: t.content,
    }));

    setChatsByDoc((prev) => ({
      ...prev,
      [docId]: [...(prev[docId] ?? []), userTurn],
    }));

    generatingIdsRef.current.add(docId);
    setGeneratingByDoc((prev) => ({
      ...prev,
      [docId]: {
        status: {
          phase: 'generating',
          round: 0,
          maxRounds: 2,
          message:
            images.length > 0 ? '正在识别参考图片并生成拓扑图…' : '正在请求模型…',
        },
        streamText: '',
      },
    }));

    const controller = new AbortController();
    abortByDocRef.current[docId] = controller;

    try {
      const result = await streamGenerateDiagram({
        prompt,
        mode: docMode,
        docId,
        providerId: uiPrefs.selectedProviderId,
        currentSource: includeCurrentSource ? prevSource : undefined,
        history: historyForApi,
        images: images.length > 0 ? images : undefined,
        signal: controller.signal,
        onStatus: (s) =>
          setGeneratingByDoc((prev) =>
            prev[docId] ? { ...prev, [docId]: { ...prev[docId], status: s } } : prev
          ),
        onDelta: (chunk) =>
          setGeneratingByDoc((prev) =>
            prev[docId]
              ? {
                  ...prev,
                  [docId]: {
                    ...prev[docId],
                    streamText: prev[docId].streamText + chunk,
                  },
                }
              : prev
          ),
      });

      // Strictly update ONLY the document `docId` that originated this request
      if (!result.refused && result.content) {
        setDocs((prev) =>
          prev.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  content: result.content,
                  updatedAt: Date.now(),
                  messageCount: (d.messageCount ?? 0) + 2,
                }
              : d
          )
        );
        setSaveStatus('已存云端');
      } else {
        setDocs((prev) =>
          prev.map((d) =>
            d.id === docId
              ? { ...d, messageCount: (d.messageCount ?? 0) + 2 }
              : d
          )
        );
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

      // Stage 2: Automatic Visual Self-Critique & Polish pass (when autoPolish is ON and draft is valid DSL)
      if (
        uiPrefs.autoPolish &&
        docMode === 'dsl' &&
        !result.refused &&
        result.valid &&
        result.content &&
        !controller.signal.aborted
      ) {
        setGeneratingByDoc((prev) =>
          prev[docId]
            ? {
                ...prev,
                [docId]: {
                  status: {
                    phase: 'generating',
                    round: 1,
                    maxRounds: 1,
                    message: '初稿已完成，正在渲染成品图并启动视觉审图美化…',
                  },
                  streamText: '',
                },
              }
            : prev
        );

        let renderedImageDataUrl: string | undefined;
        try {
          const showPortsOption =
            uiPrefs.portsMode === 'auto' ? undefined : uiPrefs.portsMode === 'show';
          const { svg } = renderMdTopo(result.content, {
            theme: uiPrefs.theme,
            showPorts: showPortsOption,
          });
          renderedImageDataUrl = await svgToPngDataUrl(svg, uiPrefs.theme, 1400);
        } catch {
          // Proceed with geometry-audit polish even if canvas capture fails
        }

        const polished = await streamPolishDiagram({
          docId,
          mode: docMode,
          currentSource: result.content,
          userGoal: displayPrompt,
          renderedImageDataUrl,
          providerId: uiPrefs.selectedProviderId,
          saveUserTurn: false,
          signal: controller.signal,
          onStatus: (s) =>
            setGeneratingByDoc((prev) =>
              prev[docId] ? { ...prev, [docId]: { ...prev[docId], status: s } } : prev
            ),
          onDelta: (chunk) =>
            setGeneratingByDoc((prev) =>
              prev[docId]
                ? {
                    ...prev,
                    [docId]: {
                      ...prev[docId],
                      streamText: prev[docId].streamText + chunk,
                    },
                  }
                : prev
            ),
        });

        if (!polished.unchanged && polished.valid && polished.content) {
          setDocs((prev) =>
            prev.map((d) =>
              d.id === docId
                ? {
                    ...d,
                    content: polished.content,
                    updatedAt: Date.now(),
                    messageCount: (d.messageCount ?? 0) + 1,
                  }
                : d
            )
          );
          setSaveStatus('已审图优化并存云端');
        } else {
          setDocs((prev) =>
            prev.map((d) =>
              d.id === docId
                ? { ...d, messageCount: (d.messageCount ?? 0) + 1 }
                : d
            )
          );
        }

        const polishTurn: ChatTurn = {
          id: `p_${Date.now()}`,
          role: 'assistant',
          content: polished.explanation,
          generatedCode: polished.unchanged ? undefined : polished.content,
          previousCode: polished.unchanged ? undefined : result.content,
          mode: polished.mode,
          repaired: polished.repaired,
          repairRounds: polished.repairRounds,
          valid: polished.valid,
          validationIssues: polished.validationIssues,
          model: polished.model,
          timestamp: Date.now(),
        };

        setChatsByDoc((prev) => ({
          ...prev,
          [docId]: [...(prev[docId] ?? []), polishTurn],
        }));
      }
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
      generatingIdsRef.current.delete(docId);
      delete abortByDocRef.current[docId];
      setGeneratingByDoc((prev) => {
        const next = { ...prev };
        delete next[docId];
        return next;
      });
    }
  };

  const handlePolishCurrent = async () => {
    if (!activeDoc || activeDoc.mode !== 'dsl') return;
    const docId = activeDoc.id;
    if (generatingIdsRef.current.has(docId)) return;

    await flushPendingSave();
    const currentSource = activeDoc.content;

    const userTurn: ChatTurn = {
      id: `up_${Date.now()}`,
      role: 'user',
      content: '✨ 请结合成品渲染图与排版体检结果，自动审图并优化布局与可读性。',
      timestamp: Date.now(),
    };

    setChatsByDoc((prev) => ({
      ...prev,
      [docId]: [...(prev[docId] ?? []), userTurn],
    }));

    generatingIdsRef.current.add(docId);
    setGeneratingByDoc((prev) => ({
      ...prev,
      [docId]: {
        status: {
          phase: 'generating',
          round: 0,
          maxRounds: 1,
          message: '正在渲染成品图并启动视觉审图美化…',
        },
        streamText: '',
      },
    }));

    const controller = new AbortController();
    abortByDocRef.current[docId] = controller;

    try {
      let renderedImageDataUrl: string | undefined;
      try {
        const showPortsOption =
          uiPrefs.portsMode === 'auto' ? undefined : uiPrefs.portsMode === 'show';
        const { svg } = renderMdTopo(currentSource, {
          theme: uiPrefs.theme,
          showPorts: showPortsOption,
        });
        renderedImageDataUrl = await svgToPngDataUrl(svg, uiPrefs.theme, 1400);
      } catch {
        // Proceed with geometry audit fallback
      }

      const polished = await streamPolishDiagram({
        docId,
        mode: 'dsl',
        currentSource,
        renderedImageDataUrl,
        providerId: uiPrefs.selectedProviderId,
        saveUserTurn: true,
        signal: controller.signal,
        onStatus: (s) =>
          setGeneratingByDoc((prev) =>
            prev[docId] ? { ...prev, [docId]: { ...prev[docId], status: s } } : prev
          ),
        onDelta: (chunk) =>
          setGeneratingByDoc((prev) =>
            prev[docId]
              ? {
                  ...prev,
                  [docId]: {
                    ...prev[docId],
                    streamText: prev[docId].streamText + chunk,
                  },
                }
              : prev
          ),
      });

      if (!polished.unchanged && polished.valid && polished.content) {
        setDocs((prev) =>
          prev.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  content: polished.content,
                  updatedAt: Date.now(),
                  messageCount: (d.messageCount ?? 0) + 2,
                }
              : d
          )
        );
        setSaveStatus('已审图优化并存云端');
      } else {
        setDocs((prev) =>
          prev.map((d) =>
            d.id === docId ? { ...d, messageCount: (d.messageCount ?? 0) + 2 } : d
          )
        );
      }

      const polishTurn: ChatTurn = {
        id: `ap_${Date.now()}`,
        role: 'assistant',
        content: polished.explanation,
        generatedCode: polished.unchanged ? undefined : polished.content,
        previousCode: polished.unchanged ? undefined : currentSource,
        mode: polished.mode,
        repaired: polished.repaired,
        repairRounds: polished.repairRounds,
        valid: polished.valid,
        validationIssues: polished.validationIssues,
        model: polished.model,
        timestamp: Date.now(),
      };

      setChatsByDoc((prev) => ({
        ...prev,
        [docId]: [...(prev[docId] ?? []), polishTurn],
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setChatsByDoc((prev) => ({
        ...prev,
        [docId]: [
          ...(prev[docId] ?? []),
          {
            id: `ep_${Date.now()}`,
            role: 'assistant',
            content: `看图美化失败：${msg}`,
            timestamp: Date.now(),
          },
        ],
      }));
    } finally {
      generatingIdsRef.current.delete(docId);
      delete abortByDocRef.current[docId];
      setGeneratingByDoc((prev) => {
        const next = { ...prev };
        delete next[docId];
        return next;
      });
    }
  };

  const handleStopActiveGeneration = () => {
    if (!activeDoc) return;
    abortByDocRef.current[activeDoc.id]?.abort();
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
    if (!lastSvg || !activeDoc) return;
    downloadSvgString(lastSvg, sanitizeFilename(activeDoc.name, activeDoc.id));
  };

  const handleDownloadPng = async () => {
    if (!lastSvg || !activeDoc) return;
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

  if (docsLoading || !activeDoc) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-xs text-slate-400">
        正在加载云端文档与历史会话…
      </div>
    );
  }

  const showMiddleWorkbench = !focusPreview && (uiPrefs.chatOpen || uiPrefs.editorOpen);

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      <TopBar
        user={user}
        docName={activeDoc.name}
        docMode={activeDoc.mode}
        saveStatus={saveStatus}
        sidebarOpen={!focusPreview && uiPrefs.sidebarOpen}
        chatOpen={!focusPreview && uiPrefs.chatOpen}
        editorOpen={!focusPreview && uiPrefs.editorOpen}
        focusPreview={focusPreview}
        portsMode={uiPrefs.portsMode}
        theme={uiPrefs.theme}
        hasSvg={Boolean(lastSvg)}
        exportingPng={exportingPng}
        copied={copied}
        onToggleSidebar={() => {
          setFocusPreview(false);
          setUiPrefs((p) => ({ ...p, sidebarOpen: !p.sidebarOpen }));
        }}
        onToggleChat={() => {
          setFocusPreview(false);
          setUiPrefs((p) => ({ ...p, chatOpen: !p.chatOpen }));
        }}
        onToggleEditor={() => {
          setFocusPreview(false);
          setUiPrefs((p) => ({ ...p, editorOpen: !p.editorOpen }));
        }}
        onToggleFocusPreview={() => setFocusPreview((f) => !f)}
        onRenameDoc={handleRenameDoc}
        onSwitchMode={handleSwitchMode}
        onTogglePorts={() =>
          setUiPrefs((p) => ({
            ...p,
            portsMode:
              p.portsMode === 'auto'
                ? 'show'
                : p.portsMode === 'show'
                  ? 'hide'
                  : 'auto',
          }))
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
        {/* Column 1 (far left, full height): Cloud Documents list */}
        {!focusPreview && uiPrefs.sidebarOpen && (
          <DocSidebar
            docs={docs}
            activeId={activeDoc.id}
            generatingDocIds={generatingDocIds}
            onSelect={selectDoc}
            onCreate={handleCreateDoc}
            onDuplicate={handleDuplicateDoc}
            onDelete={handleDeleteDoc}
            onRestoreBuiltins={handleRestoreBuiltins}
          />
        )}

        {/* Columns 2 & 3 (for active document): AI Chat + Source Editor on top, PromptComposer spanning ONLY cols 2 & 3 at bottom */}
        {showMiddleWorkbench && (
          <div className="flex flex-col shrink-0 min-h-0 border-r border-slate-200 dark:border-slate-800 max-w-[68vw]">
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {uiPrefs.chatOpen && (
                <>
                  <AiChatPane
                    width={uiPrefs.chatWidth}
                    mode={activeDoc.mode}
                    turns={activeTurns}
                    isGenerating={isActiveGenerating}
                    liveStatus={activeGenState?.status ?? null}
                    liveStreamText={activeGenState?.streamText ?? ''}
                    hasModels={models.length > 0}
                    onSendPrompt={handleSendPrompt}
                    onPolishCurrent={handlePolishCurrent}
                    onClearChat={handleClearChat}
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
                      onBlur={() => void flushPendingSave()}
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

            {/* Wide AI Prompt Composer spanning ONLY columns 2 & 3 (AI Chat + Source Editor) */}
            {uiPrefs.chatOpen && (
              <PromptComposer
                docName={activeDoc.name}
                mode={activeDoc.mode}
                models={models}
                selectedProviderId={uiPrefs.selectedProviderId}
                includeCurrentSource={includeCurrentSource}
                autoPolish={uiPrefs.autoPolish}
                isGenerating={isActiveGenerating}
                isAdmin={user.role === 'admin'}
                onSelectProvider={(id) =>
                  setUiPrefs((p) => ({ ...p, selectedProviderId: id }))
                }
                onToggleIncludeCurrentSource={setIncludeCurrentSource}
                onToggleAutoPolish={(val) =>
                  setUiPrefs((p) => ({ ...p, autoPolish: val }))
                }
                onSendPrompt={handleSendPrompt}
                onStop={handleStopActiveGeneration}
                onOpenAdmin={openAdmin}
              />
            )}
          </div>
        )}

        {/* Right Preview Canvas (full height; expands 100% when focusPreview is enabled) */}
        <PreviewPane
          docName={activeDoc.name}
          mode={activeDoc.mode}
          source={activeDoc.content}
          theme={uiPrefs.theme}
          portsMode={uiPrefs.portsMode}
          focusPreview={focusPreview}
          onToggleFocusPreview={() => setFocusPreview((f) => !f)}
          onRenderStateChange={handleRenderStateChange}
        />
      </main>
    </div>
  );
}
