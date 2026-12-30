import type {
  DocMode,
  LlmSettings,
  StudioDoc,
  UiPrefs,
  WorkspaceState,
} from '../types';
import { PRESETS } from './presets';

const WORKSPACE_KEY = 'md-topo-studio.workspace.v1';
const UI_PREFS_KEY = 'md-topo-studio.ui.v1';
const LLM_SETTINGS_KEY = 'md-topo-studio.llm.v1';

function uid(): string {
  return `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createBuiltinDocs(): StudioDoc[] {
  const now = Date.now();
  return PRESETS.map((p, idx) => ({
    id: `builtin_${p.id}`,
    name: p.name,
    mode: p.mode,
    content: p.content,
    updatedAt: now - idx * 1000,
    builtinId: p.id,
  }));
}

export function loadWorkspace(): WorkspaceState {
  try {
    const raw = window.localStorage.getItem(WORKSPACE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
      if (Array.isArray(parsed.docs) && parsed.docs.length > 0) {
        const activeId =
          typeof parsed.activeId === 'string' &&
          parsed.docs.some((d) => d.id === parsed.activeId)
            ? parsed.activeId
            : parsed.docs[0].id;
        return { docs: parsed.docs, activeId };
      }
    }
  } catch {
    // ignore storage errors
  }
  const docs = createBuiltinDocs();
  return { docs, activeId: docs[0].id };
}

export function saveWorkspace(state: WorkspaceState): void {
  try {
    window.localStorage.setItem(WORKSPACE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function getActiveDoc(state: WorkspaceState): StudioDoc {
  return state.docs.find((d) => d.id === state.activeId) ?? state.docs[0];
}

export function createDoc(
  state: WorkspaceState,
  mode: DocMode,
  initialContent?: string,
  initialName?: string
): WorkspaceState {
  const count = state.docs.length + 1;
  const doc: StudioDoc = {
    id: uid(),
    name:
      initialName ||
      (mode === 'markdown' ? `未命名技术文档 ${count}` : `未命名拓扑图 ${count}`),
    mode,
    content:
      initialContent ??
      (mode === 'markdown'
        ? `# 新建技术文档\n\n\`\`\`mdtopo\na: 入口服务 (blue)\nb: 核心服务 (green)\n\nrow: a, b\na -> b : 请求\n\`\`\`\n`
        : `title: 新建拓扑图\n\na: 客户端 (blue)\nb: 服务端 (green)\n\nrow: a, b\na -> b : HTTP\n`),
    updatedAt: Date.now(),
  };
  return {
    docs: [doc, ...state.docs],
    activeId: doc.id,
  };
}

export function duplicateDoc(state: WorkspaceState, id: string): WorkspaceState {
  const target = state.docs.find((d) => d.id === id);
  if (!target) return state;
  const copy: StudioDoc = {
    ...target,
    id: uid(),
    name: `${target.name} 副本`,
    builtinId: undefined,
    updatedAt: Date.now(),
  };
  const idx = state.docs.findIndex((d) => d.id === id);
  const nextDocs = [...state.docs];
  nextDocs.splice(idx + 1, 0, copy);
  return { docs: nextDocs, activeId: copy.id };
}

export function deleteDoc(state: WorkspaceState, id: string): WorkspaceState {
  const remaining = state.docs.filter((d) => d.id !== id);
  if (remaining.length === 0) {
    const fresh = createBuiltinDocs();
    return { docs: fresh, activeId: fresh[0].id };
  }
  const activeId = state.activeId === id ? remaining[0].id : state.activeId;
  return { docs: remaining, activeId };
}

export function restoreBuiltinDocs(
  state: WorkspaceState
): { state: WorkspaceState; addedCount: number } {
  const existingBuiltins = new Set(
    state.docs.map((d) => d.builtinId).filter(Boolean)
  );
  const missing = createBuiltinDocs().filter(
    (d) => d.builtinId && !existingBuiltins.has(d.builtinId)
  );
  if (missing.length === 0) {
    return { state, addedCount: 0 };
  }
  return {
    state: {
      docs: [...state.docs, ...missing],
      activeId: missing[0].id,
    },
    addedCount: missing.length,
  };
}

export function loadUiPrefs(): UiPrefs {
  const defaults: UiPrefs = {
    sidebarOpen: true,
    chatOpen: true,
    editorOpen: true,
    editorWidth: 380,
    chatWidth: 340,
    showPorts: true,
    theme: 'light',
  };
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<UiPrefs>;
      return {
        sidebarOpen:
          typeof p.sidebarOpen === 'boolean' ? p.sidebarOpen : defaults.sidebarOpen,
        chatOpen: typeof p.chatOpen === 'boolean' ? p.chatOpen : defaults.chatOpen,
        editorOpen:
          typeof p.editorOpen === 'boolean' ? p.editorOpen : defaults.editorOpen,
        editorWidth:
          typeof p.editorWidth === 'number' && p.editorWidth >= 220
            ? p.editorWidth
            : defaults.editorWidth,
        chatWidth:
          typeof p.chatWidth === 'number' && p.chatWidth >= 260
            ? p.chatWidth
            : defaults.chatWidth,
        showPorts:
          typeof p.showPorts === 'boolean' ? p.showPorts : defaults.showPorts,
        theme: p.theme === 'dark' ? 'dark' : 'light',
      };
    }
  } catch {
    // ignore
  }
  return defaults;
}

export function saveUiPrefs(prefs: UiPrefs): void {
  try {
    window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadLlmSettings(): LlmSettings {
  const defaults: LlmSettings = {
    baseUrl: '',
    model: '',
    apiKey: '',
    maxRepairRounds: 2,
    temperature: 0.2,
  };
  try {
    const raw = window.localStorage.getItem(LLM_SETTINGS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<LlmSettings>;
      return {
        baseUrl: typeof p.baseUrl === 'string' ? p.baseUrl : '',
        model: typeof p.model === 'string' ? p.model : '',
        apiKey: typeof p.apiKey === 'string' ? p.apiKey : '',
        maxRepairRounds:
          typeof p.maxRepairRounds === 'number' && Number.isFinite(p.maxRepairRounds)
            ? Math.min(3, Math.max(0, p.maxRepairRounds))
            : 2,
        temperature:
          typeof p.temperature === 'number' && Number.isFinite(p.temperature)
            ? Math.min(1.5, Math.max(0, p.temperature))
            : 0.2,
      };
    }
  } catch {
    // ignore
  }
  return defaults;
}

export function saveLlmSettings(settings: LlmSettings): void {
  try {
    window.localStorage.setItem(LLM_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
