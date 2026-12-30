import type {
  DocMode,
  GenerateResultPayload,
  LlmSettings,
  ServerHealth,
  StatusEventPayload,
} from '../types';

export async function fetchServerHealth(): Promise<ServerHealth | null> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return null;
    return (await res.json()) as ServerHealth;
  } catch {
    return null;
  }
}

export interface StreamGenerateParams {
  prompt: string;
  mode: DocMode;
  currentSource?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  llmSettings: LlmSettings;
  signal?: AbortSignal;
  onStatus: (status: StatusEventPayload) => void;
  onDelta: (chunk: string) => void;
}

export async function streamGenerateDiagram(
  params: StreamGenerateParams
): Promise<GenerateResultPayload> {
  const { llmSettings, signal, onStatus, onDelta } = params;

  const llmConfig: Record<string, unknown> = {
    temperature: llmSettings.temperature,
  };
  if (llmSettings.baseUrl.trim()) llmConfig.baseUrl = llmSettings.baseUrl.trim();
  if (llmSettings.model.trim()) llmConfig.model = llmSettings.model.trim();
  if (llmSettings.apiKey.trim()) llmConfig.apiKey = llmSettings.apiKey.trim();

  const res = await fetch('/api/ai/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: params.prompt,
      mode: params.mode,
      currentSource: params.currentSource,
      history: params.history,
      llmConfig,
      maxRepairRounds: llmSettings.maxRepairRounds,
    }),
    signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `服务请求失败 (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalResult: GenerateResultPayload | null = null;
  let streamError: string | null = null;

  const processBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    try {
      const parsed = JSON.parse(rawData);
      if (eventName === 'status') {
        onStatus(parsed as StatusEventPayload);
      } else if (eventName === 'delta') {
        if (typeof parsed.content === 'string') {
          onDelta(parsed.content);
        }
      } else if (eventName === 'result') {
        finalResult = parsed as GenerateResultPayload;
      } else if (eventName === 'error') {
        streamError = parsed.message || 'AI 生成失败';
      }
    } catch {
      // ignore malformed frames
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    for (const block of blocks) {
      if (block.trim()) processBlock(block);
    }
  }

  if (buffer.trim()) {
    processBlock(buffer);
  }

  if (streamError) {
    throw new Error(streamError);
  }
  if (!finalResult) {
    throw new Error('未收到完整的生成结果，请检查后端日志或稍后重试。');
  }
  return finalResult;
}
