import type { ThemeMode } from 'md-topo';

export type DocMode = 'dsl' | 'markdown';
export type UserRole = 'admin' | 'user';

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
}

export interface PublicModel {
  id: number;
  name: string;
  model: string;
  isDefault: boolean;
  maxRepairRounds: number;
}

export interface AdminProvider {
  id: number;
  name: string;
  baseUrl: string;
  model: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  temperature: number;
  maxRepairRounds: number;
  enabled: boolean;
  isDefault: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface AdminUser {
  id: number;
  username: string;
  role: UserRole;
  enabled: boolean;
  createdAt: string;
}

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
  selectedProviderId: number | null;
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

export interface ImageAttachment {
  id: string;
  name: string;
  dataUrl: string;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: ImageAttachment[];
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
