export type DocMode = 'dsl' | 'markdown';
export type ApiProtocol = 'openai-chat' | 'openai-responses';

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

export interface ImageAttachmentDto {
  name?: string;
  dataUrl: string;
}

export interface LlmOverrideConfig {
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  protocol?: ApiProtocol;
  temperature?: number;
}

export interface GenerateRequestDto {
  prompt: string;
  mode: DocMode;
  docId?: string;
  currentSource?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  images?: ImageAttachmentDto[];
  modelId?: number;
  /** @deprecated alias for modelId */
  providerId?: number;
  llmConfig?: LlmOverrideConfig;
  maxRepairRounds?: number;
  extraSystemPrompt?: string;
  guardrailEnabled?: boolean;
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
  refused?: boolean;
  repaired: boolean;
  repairRounds: number;
  validationIssues: ValidationIssue[];
  model: string;
}
