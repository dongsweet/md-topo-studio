import { Injectable } from '@nestjs/common';
import { parseDiagram, ParseSyntaxError } from 'md-topo';
import { getServerEnv } from '../config/env';
import {
  DocMode,
  GenerateRequestDto,
  GenerateResultPayload,
  StatusEventPayload,
  ValidationIssue,
  ValidationResult,
} from './ai.dto';
import { LlmService } from './llm.service';
import { PromptService } from './prompt.service';

export interface GenerateCallbacks {
  onStatus?: (status: StatusEventPayload) => void;
  onDelta?: (chunk: string) => void;
}

const FENCE_RE = /```[ \t]*(mdtopo|mdplot)(?:[^\r\n]*)\r?\n([\s\S]*?)```/gi;
const REFUSED_PREFIX_RE = /^\[REFUSED\]\s*/i;

@Injectable()
export class DiagramService {
  constructor(
    private readonly promptService: PromptService,
    private readonly llmService: LlmService
  ) {}

  extractOutput(
    rawText: string,
    mode: DocMode
  ): { content: string; explanation: string } {
    const trimmed = rawText.trim();

    if (mode === 'markdown') {
      const outerMd = trimmed.match(/^```(?:markdown|md)\r?\n([\s\S]*?)\r?\n```$/i);
      const mdContent = outerMd ? outerMd[1].trim() : trimmed;
      return {
        content: mdContent,
        explanation: '已生成包含 md-topo 图表的 Markdown 技术文档。',
      };
    }

    FENCE_RE.lastIndex = 0;
    const match = FENCE_RE.exec(trimmed);
    if (match) {
      const code = match[2].trim();
      const before = trimmed.slice(0, match.index).trim();
      const after = trimmed.slice(match.index + match[0].length).trim();
      const explanation = [before, after].filter(Boolean).join('\n\n').trim();
      return { content: code, explanation };
    }

    const genericFence = trimmed.match(/```[ \t]*\w*\r?\n([\s\S]*?)```/);
    if (genericFence) {
      const code = genericFence[1].trim();
      const before = trimmed.slice(0, genericFence.index ?? 0).trim();
      const after = trimmed
        .slice((genericFence.index ?? 0) + genericFence[0].length)
        .trim();
      return {
        content: code,
        explanation: [before, after].filter(Boolean).join('\n\n').trim(),
      };
    }

    return { content: trimmed, explanation: '' };
  }

  validateSource(source: string, mode: DocMode): ValidationResult {
    const issues: ValidationIssue[] = [];

    if (mode === 'dsl') {
      const trimmed = source.trim();
      if (!trimmed) {
        return {
          valid: false,
          blockCount: 0,
          issues: [{ blockIndex: 0, message: '未检测到有效的 md-topo 代码内容' }],
        };
      }
      try {
        parseDiagram(trimmed);
        return { valid: true, blockCount: 1, issues: [] };
      } catch (err) {
        issues.push(this.toValidationIssue(0, err));
        return { valid: false, blockCount: 1, issues };
      }
    }

    FENCE_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    let blockIndex = 0;
    while ((match = FENCE_RE.exec(source)) !== null) {
      const code = match[2];
      try {
        parseDiagram(code);
      } catch (err) {
        issues.push(this.toValidationIssue(blockIndex, err));
      }
      blockIndex += 1;
    }

    return {
      valid: issues.length === 0,
      blockCount: blockIndex,
      issues,
    };
  }

  async generateWithAutoRepair(
    dto: GenerateRequestDto,
    callbacks: GenerateCallbacks = {},
    signal?: AbortSignal
  ): Promise<GenerateResultPayload> {
    const env = getServerEnv();
    const maxRepairRounds =
      typeof dto.maxRepairRounds === 'number' &&
      Number.isFinite(dto.maxRepairRounds)
        ? Math.min(3, Math.max(0, dto.maxRepairRounds))
        : env.maxRepairRounds;

    const messages = this.promptService.buildConversationMessages({
      mode: dto.mode,
      prompt: dto.prompt,
      currentSource: dto.currentSource,
      history: dto.history,
      images: dto.images,
      guardrailEnabled: dto.guardrailEnabled,
      extraSystemPrompt: dto.extraSystemPrompt,
    });

    let repairRounds = 0;
    let lastContent = '';
    let lastExplanation = '';
    let lastModel = dto.llmConfig?.model || env.llmModel;
    let lastValidation: ValidationResult = {
      valid: false,
      blockCount: 0,
      issues: [],
    };

    for (let attempt = 0; attempt <= maxRepairRounds; attempt++) {
      const isRepair = attempt > 0;
      callbacks.onStatus?.({
        phase: isRepair ? 'repairing' : 'generating',
        round: attempt,
        maxRounds: maxRepairRounds,
        message: isRepair
          ? `检测到语法报错，正在自动修复 (${attempt}/${maxRepairRounds})…`
          : dto.mode === 'dsl'
            ? '正在根据描述生成 md-topo 拓扑图…'
            : '正在生成 Markdown 技术文档与拓扑图…',
      });

      const completion = await this.llmService.streamChatCompletion(
        messages,
        dto.llmConfig,
        isRepair ? undefined : callbacks.onDelta,
        signal
      );

      lastModel = completion.model;

      // Guardrail refusal short-circuit: skip syntax validation & repair retries
      const rawTrimmed = completion.content.trim();
      if (attempt === 0 && REFUSED_PREFIX_RE.test(rawTrimmed)) {
        const refusalText =
          rawTrimmed.replace(REFUSED_PREFIX_RE, '').trim() ||
          '抱歉，本工作台仅支持拓扑图、流程图与技术 Markdown 文档的绘制与修改。';
        callbacks.onStatus?.({
          phase: 'done',
          round: 0,
          maxRounds: maxRepairRounds,
          message: '已触发话题与安全护栏',
        });
        return {
          mode: dto.mode,
          content: '',
          explanation: refusalText,
          valid: true,
          refused: true,
          repaired: false,
          repairRounds: 0,
          validationIssues: [],
          model: lastModel,
        };
      }

      const extracted = this.extractOutput(completion.content, dto.mode);
      lastContent = extracted.content;
      lastExplanation = extracted.explanation;

      callbacks.onStatus?.({
        phase: 'validating',
        round: attempt,
        maxRounds: maxRepairRounds,
        message: '正在使用 md-topo 引擎校验语法…',
      });

      lastValidation = this.validateSource(lastContent, dto.mode);
      if (lastValidation.valid) {
        repairRounds = attempt;
        callbacks.onStatus?.({
          phase: 'done',
          round: attempt,
          maxRounds: maxRepairRounds,
          message:
            attempt > 0
              ? `已自动修复并通过语法校验（修复 ${attempt} 轮）`
              : '语法校验通过',
        });

        return {
          mode: dto.mode,
          content: lastContent,
          explanation: lastExplanation,
          valid: true,
          repaired: attempt > 0,
          repairRounds,
          validationIssues: [],
          model: lastModel,
        };
      }

      if (attempt < maxRepairRounds) {
        repairRounds = attempt + 1;
        messages.push({ role: 'assistant', content: completion.content });
        messages.push({
          role: 'user',
          content: this.promptService.buildRepairPrompt(
            dto.mode,
            lastValidation.issues
          ),
        });
      }
    }

    callbacks.onStatus?.({
      phase: 'done',
      round: repairRounds,
      maxRounds: maxRepairRounds,
      message: `已完成 ${repairRounds} 轮自动修复，但仍存在语法错误，已返回最新结果供手动调整`,
    });

    return {
      mode: dto.mode,
      content: lastContent,
      explanation: lastExplanation,
      valid: false,
      repaired: repairRounds > 0,
      repairRounds,
      validationIssues: lastValidation.issues,
      model: lastModel,
    };
  }

  private toValidationIssue(blockIndex: number, err: unknown): ValidationIssue {
    if (err instanceof ParseSyntaxError) {
      return {
        blockIndex,
        line: err.line,
        message: err.message,
      };
    }
    return {
      blockIndex,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
