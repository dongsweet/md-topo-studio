import type { ThemeMode } from 'md-topo';

export type DocMode = 'dsl' | 'markdown';
export type UserRole = 'admin' | 'user';
export type ApiProtocol = 'openai-chat' | 'openai-responses';
export type PortsDisplayMode = 'auto' | 'show' | 'hide';

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
}

export interface PublicModel {
  id: number;
  providerName: string;
  name: string;
  model: string;
  isDefault: boolean;
  maxRepairRounds: number;
}

export interface AdminModel {
  id: number;
  providerId: number;
  modelId: string;
  displayName: string;
  enabled: boolean;
  isDefault: boolean;
  sortOrder: number;
}

export interface AdminProvider {
  id: number;
  name: string;
  baseUrl: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  protocol: ApiProtocol;
  temperature: number;
  maxRepairRounds: number;
  enabled: boolean;
  models: AdminModel[];
  updatedAt: string;
}

export interface PromptSettings {
  guardrailEnabled: boolean;
  extraSystemPrompt: string;
  builtinGuardrail: string;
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
  messageCount?: number;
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
  portsMode: PortsDisplayMode;
  theme: ThemeMode;
  selectedProviderId: number | null;
  autoPolish: boolean;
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
  refused?: boolean;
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
  refused?: boolean;
  repaired?: boolean;
  repairRounds?: number;
  valid?: boolean;
  validationIssues?: ValidationIssue[];
  model?: string;
  timestamp: number;
}
