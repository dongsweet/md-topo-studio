import type { ThemeMode } from 'md-topo';

export type DocMode = 'dsl' | 'markdown';

export interface StudioDoc {
  id: string;
  name: string;
  mode: DocMode;
  content: string;
  updatedAt: number;
  builtinId?: string;
}

export interface WorkspaceState {
  docs: StudioDoc[];
  activeId: string;
}

export interface UiPrefs {
  sidebarOpen: boolean;
  chatOpen: boolean;
  editorOpen: boolean;
  editorWidth: number;
  chatWidth: number;
  showPorts: boolean;
  theme: ThemeMode;
}

export interface LlmSettings {
  baseUrl: string;
  model: string;
  apiKey: string;
  maxRepairRounds: number;
  temperature: number;
}

export interface ServerHealth {
  status: string;
  dslSpecLoaded: boolean;
  dslSpecLength: number;
  hasDefaultKey: boolean;
  defaultBaseUrl: string;
  defaultModel: string;
  maxRepairRounds: number;
}

export interface ValidationIssue {
  blockIndex: number;
  line?: number;
  message: string;
}

export type StreamPhase =
  | 'generating'
  | 'validating'
  | 'repairing'
  | 'done'
  | 'error';

export interface StatusEventPayload {
  phase: StreamPhase;
  round: number;
  maxRounds: number;
  message: string;
}

export interface GenerateResultPayload {
  mode: DocMode;
  content: string;
  explanation: string;
  valid: boolean;
  repaired: boolean;
  repairRounds: number;
  validationIssues: ValidationIssue[];
  model: string;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  generatedCode?: string;
  previousCode?: string;
  mode?: DocMode;
  repaired?: boolean;
  repairRounds?: number;
  valid?: boolean;
  validationIssues?: ValidationIssue[];
  model?: string;
  timestamp: number;
}
