import type { UiPrefs } from '../types';

const UI_PREFS_KEY = 'md-topo-studio.ui.v1';

export function loadUiPrefs(): UiPrefs {
  const defaults: UiPrefs = {
    sidebarOpen: true,
    chatOpen: true,
    editorOpen: true,
    editorWidth: 340,
    chatWidth: 320,
    portsMode: 'auto',
    theme: 'light',
    selectedProviderId: null,
    autoPolish: true,
  };
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<UiPrefs> & { showPorts?: boolean };
      const portsMode =
        p.portsMode === 'auto' || p.portsMode === 'show' || p.portsMode === 'hide'
          ? p.portsMode
          : p.showPorts === false
            ? 'hide'
            : 'auto';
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
          typeof p.chatWidth === 'number' && p.chatWidth >= 240
            ? p.chatWidth
            : defaults.chatWidth,
        portsMode,
        theme: p.theme === 'dark' ? 'dark' : 'light',
        selectedProviderId:
          typeof p.selectedProviderId === 'number' ? p.selectedProviderId : null,
        autoPolish:
          typeof p.autoPolish === 'boolean' ? p.autoPolish : defaults.autoPolish,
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
