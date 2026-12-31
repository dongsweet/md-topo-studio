import type {
  DocMode,
  GenerateResultPayload,
  ImageAttachment,
  StatusEventPayload,
} from '../types';
import { getAuthToken } from './api';

export interface StreamGenerateParams {
  prompt: string;
  mode: DocMode;
  docId?: string;
  providerId?: number | null;
  currentSource?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  images?: ImageAttachment[];
  signal?: AbortSignal;
  onStatus: (status: StatusEventPayload) => void;
  onDelta: (chunk: string) => void;
}

export interface StreamPolishParams {
  docId?: string;
  mode: DocMode;
  currentSource: string;
  userGoal?: string;
  renderedImageDataUrl?: string;
  providerId?: number | null;
  saveUserTurn?: boolean;
  signal?: AbortSignal;
  onStatus: (status: StatusEventPayload) => void;
  onDelta: (chunk: string) => void;
}

async function consumeSseResult<T>(
  res: Response,
  onStatus: (status: StatusEventPayload) => void,
  onDelta: (chunk: string) => void
): Promise<T> {
  if (!res.ok || !res.body) {
    let errMsg = `服务请求失败 (${res.status})`;
    try {
      const data = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(data.message)) errMsg = data.message.join('; ');
      else if (data.message) errMsg = data.message;
    } catch {
      const text = await res.text().catch(() => '');
      if (text) errMsg = text;
    }
    throw new Error(errMsg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalResult: T | null = null;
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
        finalResult = parsed as T;
      } else if (eventName === 'error') {
        streamError = parsed.message || 'AI 处理失败';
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

export async function streamGenerateDiagram(
  params: StreamGenerateParams
): Promise<GenerateResultPayload> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch('/api/ai/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      prompt: params.prompt,
      mode: params.mode,
      docId: params.docId,
      modelId:
        typeof params.providerId === 'number' ? params.providerId : undefined,
      providerId:
        typeof params.providerId === 'number' ? params.providerId : undefined,
      currentSource: params.currentSource,
      history: params.history,
      images: params.images?.map((img) => ({
        name: img.name,
        dataUrl: img.dataUrl,
      })),
    }),
    signal: params.signal,
  });

  return consumeSseResult<GenerateResultPayload>(
    res,
    params.onStatus,
    params.onDelta
  );
}

export async function streamPolishDiagram(
  params: StreamPolishParams
): Promise<GenerateResultPayload & { unchanged?: boolean; usedVision?: boolean }> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch('/api/ai/polish', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      docId: params.docId,
      mode: params.mode,
      currentSource: params.currentSource,
      userGoal: params.userGoal,
      renderedImageDataUrl: params.renderedImageDataUrl,
      modelId:
        typeof params.providerId === 'number' ? params.providerId : undefined,
      providerId:
        typeof params.providerId === 'number' ? params.providerId : undefined,
      saveUserTurn: params.saveUserTurn,
    }),
    signal: params.signal,
  });

  return consumeSseResult<
    GenerateResultPayload & { unchanged?: boolean; usedVision?: boolean }
  >(res, params.onStatus, params.onDelta);
}
