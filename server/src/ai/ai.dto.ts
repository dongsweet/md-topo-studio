export type DocMode = 'dsl' | 'markdown';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmOverrideConfig {
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  temperature?: number;
}

export interface GenerateRequestDto {
  prompt: string;
  mode: DocMode;
  currentSource?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  providerId?: number;
  llmConfig?: LlmOverrideConfig;
  maxRepairRounds?: number;
}

export interface ValidateRequestDto {
  source: string;
  mode: DocMode;
}

export interface ValidationIssue {
  blockIndex: number;
  line?: number;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  blockCount: number;
  issues: ValidationIssue[];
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
