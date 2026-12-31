import { Injectable } from '@nestjs/common';
import { getServerEnv } from '../config/env';
import { ApiProtocol, ChatMessage, LlmOverrideConfig } from './ai.dto';

export interface ResolvedLlmConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  protocol: ApiProtocol;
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
    const protocol: ApiProtocol =
      override?.protocol === 'openai-responses'
        ? 'openai-responses'
        : 'openai-chat';
    const temperature =
      typeof override?.temperature === 'number' &&
      Number.isFinite(override.temperature)
        ? override.temperature
        : 0.2;

    if (!apiKey) {
      throw new Error(
        '未配置大模型 API Key：请由管理员进入「管理后台 → 模型服务商」配置。'
      );
    }

    return {
      baseUrl,
      model,
      apiKey,
      protocol,
      temperature,
      timeoutMs: env.llmTimeoutMs,
    };
  }

  /** Fetch available model IDs from GET {baseUrl}/models */
  async fetchAvailableModels(
    baseUrl: string,
    apiKey: string
  ): Promise<string[]> {
    const cleanUrl = baseUrl.trim().replace(/\/+$/, '');
    const endpoint = cleanUrl.endsWith('/models')
      ? cleanUrl
      : `${cleanUrl}/models`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15_000);

    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey.trim()}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(
          `获取模型列表失败 (${res.status} ${res.statusText})${text ? `: ${text.slice(0, 200)}` : ''}`
        );
      }

      const json = (await res.json()) as {
        data?: Array<{ id?: string }>;
        models?: Array<{ id?: string; name?: string }>;
      };

      const rawList = Array.isArray(json.data)
        ? json.data.map((m) => m.id).filter((id): id is string => Boolean(id))
        : Array.isArray(json.models)
          ? json.models
              .map((m) => m.id || m.name)
              .filter((id): id is string => Boolean(id))
          : [];

      return Array.from(new Set(rawList)).sort((a, b) => a.localeCompare(b));
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('获取可用模型超时，请检查 API 地址与网络连通性');
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async streamChatCompletion(
    messages: ChatMessage[],
    override?: LlmOverrideConfig,
    onDelta?: (chunk: string) => void,
    signal?: AbortSignal
  ): Promise<LlmCompletionResult> {
    const cfg = this.resolveConfig(override);
    if (cfg.protocol === 'openai-responses') {
      return this.streamResponsesApi(messages, cfg, onDelta, signal);
    }
    return this.streamChatCompletionsApi(messages, cfg, onDelta, signal);
  }

  private async streamChatCompletionsApi(
    messages: ChatMessage[],
    cfg: ResolvedLlmConfig,
    onDelta?: (chunk: string) => void,
    signal?: AbortSignal
  ): Promise<LlmCompletionResult> {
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
        await this.throwUpstreamError(response, messages);
      }

      const contentType = response.headers.get('content-type') || '';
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
          if (!line || line.startsWith(':') || !line.startsWith('data:')) continue;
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
            // ignore keep-alive frames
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

  /** OpenAI Responses API (/v1/responses) compatible streaming implementation */
  private async streamResponsesApi(
    messages: ChatMessage[],
    cfg: ResolvedLlmConfig,
    onDelta?: (chunk: string) => void,
    signal?: AbortSignal
  ): Promise<LlmCompletionResult> {
    const endpoint = cfg.baseUrl.endsWith('/responses')
      ? cfg.baseUrl
      : `${cfg.baseUrl}/responses`;

    const systemMsgs = messages
      .filter((m) => m.role === 'system')
      .map((m) => (typeof m.content === 'string' ? m.content : ''))
      .filter(Boolean);
    const instructions = systemMsgs.join('\n\n') || undefined;

    const input = messages
      .filter((m) => m.role !== 'system')
      .map((m) => {
        if (typeof m.content === 'string') {
          return { role: m.role, content: m.content };
        }
        return {
          role: m.role,
          content: m.content.map((part) =>
            part.type === 'text'
              ? { type: 'input_text', text: part.text }
              : { type: 'input_image', image_url: part.image_url.url }
          ),
        };
      });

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
          instructions,
          input,
          temperature: cfg.temperature,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        await this.throwUpstreamError(response, messages);
      }

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json') || !response.body) {
        const json = (await response.json()) as {
          model?: string;
          output_text?: string;
          output?: Array<{ content?: Array<{ text?: string }> }>;
        };
        const full =
          json.output_text ||
          json.output
            ?.flatMap((o) => o.content || [])
            .map((c) => c.text || '')
            .join('') ||
          '';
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
          if (!line || line.startsWith(':') || !line.startsWith('data:')) continue;
          const dataStr = line.slice(5).trim();
          if (dataStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(dataStr) as {
              type?: string;
              delta?: string;
              model?: string;
              response?: {
                model?: string;
                output_text?: string;
                output?: Array<{ content?: Array<{ text?: string }> }>;
              };
            };

            if (parsed.model) actualModel = parsed.model;
            if (parsed.response?.model) actualModel = parsed.response.model;

            if (
              parsed.type === 'response.output_text.delta' &&
              typeof parsed.delta === 'string'
            ) {
              fullContent += parsed.delta;
              onDelta?.(parsed.delta);
            } else if (
              parsed.type === 'response.completed' &&
              !fullContent &&
              parsed.response
            ) {
              const fallbackText =
                parsed.response.output_text ||
                parsed.response.output
                  ?.flatMap((o) => o.content || [])
                  .map((c) => c.text || '')
                  .join('') ||
                '';
              if (fallbackText) {
                fullContent = fallbackText;
                onDelta?.(fallbackText);
              }
            }
          } catch {
            // ignore non-JSON frames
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

  private async throwUpstreamError(
    response: Response,
    messages: ChatMessage[]
  ): Promise<never> {
    const errBody = await response.text().catch(() => '');
    const snippet = errBody.slice(0, 400);
    const hasImages = messages.some((m) => Array.isArray(m.content));
    const visionHint =
      hasImages && response.status === 400
        ? '（提示：当前所选模型可能不支持图片识别，请在管理后台配置支持视觉的模型后切换使用）'
        : '';
    throw new Error(
      `大模型接口请求失败 (${response.status} ${response.statusText})${snippet ? `: ${snippet}` : ''}${visionHint}`
    );
  }
}
