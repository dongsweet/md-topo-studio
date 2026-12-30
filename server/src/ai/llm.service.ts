import { Injectable } from '@nestjs/common';
import { getServerEnv } from '../config/env';
import { ChatMessage, LlmOverrideConfig } from './ai.dto';

export interface ResolvedLlmConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature: number;
  timeoutMs: number;
}

export interface LlmCompletionResult {
  content: string;
  model: string;
}

@Injectable()
export class LlmService {
  resolveConfig(override?: LlmOverrideConfig): ResolvedLlmConfig {
    const env = getServerEnv();
    const baseUrl = (override?.baseUrl?.trim() || env.llmBaseUrl).replace(
      /\/+$/,
      ''
    );
    const model = override?.model?.trim() || env.llmModel;
    const apiKey = override?.apiKey?.trim() || env.llmApiKey;
    const temperature =
      typeof override?.temperature === 'number' &&
      Number.isFinite(override.temperature)
        ? override.temperature
        : 0.2;

    if (!apiKey) {
      throw new Error(
        '未配置大模型 API Key：请在右上角「模型设置」中填写，或在服务端 .env 中配置 LLM_API_KEY。'
      );
    }

    return {
      baseUrl,
      model,
      apiKey,
      temperature,
      timeoutMs: env.llmTimeoutMs,
    };
  }

  async streamChatCompletion(
    messages: ChatMessage[],
    override?: LlmOverrideConfig,
    onDelta?: (chunk: string) => void,
    signal?: AbortSignal
  ): Promise<LlmCompletionResult> {
    const cfg = this.resolveConfig(override);
    const endpoint = cfg.baseUrl.endsWith('/chat/completions')
      ? cfg.baseUrl
      : `${cfg.baseUrl}/chat/completions`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), cfg.timeoutMs);
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          temperature: cfg.temperature,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        const snippet = errBody.slice(0, 400);
        const hasImages = messages.some((m) => Array.isArray(m.content));
        const visionHint =
          hasImages && response.status === 400
            ? '（提示：当前所选模型可能不支持图片识别，请在管理后台配置支持视觉的模型如 Qwen-VL / GPT-4o / Gemini 后切换使用）'
            : '';
        throw new Error(
          `大模型接口请求失败 (${response.status} ${response.statusText})${snippet ? `: ${snippet}` : ''}${visionHint}`
        );
      }

      const contentType = response.headers.get('content-type') || '';

      // Fallback if upstream returned standard non-streaming JSON
      if (contentType.includes('application/json') || !response.body) {
        const json = (await response.json()) as {
          model?: string;
          choices?: Array<{ message?: { content?: string } }>;
        };
        const full = json.choices?.[0]?.message?.content ?? '';
        if (full && onDelta) onDelta(full);
        return { content: full, model: json.model || cfg.model };
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let fullContent = '';
      let actualModel = cfg.model;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || line.startsWith(':')) continue;
          if (!line.startsWith('data:')) continue;

          const dataStr = line.slice(5).trim();
          if (dataStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(dataStr) as {
              model?: string;
              choices?: Array<{
                delta?: { content?: string };
                message?: { content?: string };
              }>;
            };
            if (parsed.model) actualModel = parsed.model;
            const delta =
              parsed.choices?.[0]?.delta?.content ??
              parsed.choices?.[0]?.message?.content ??
              '';
            if (delta) {
              fullContent += delta;
              onDelta?.(delta);
            }
          } catch {
            // Ignore partial or non-JSON keep-alive frames
          }
        }
      }

      return { content: fullContent, model: actualModel };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('请求已取消或大模型响应超时，请稍后重试。');
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
