import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  ChatContentPart,
  ChatMessage,
  DocMode,
  ImageAttachmentDto,
  ValidationIssue,
} from './ai.dto';

@Injectable()
export class PromptService {
  private readonly logger = new Logger(PromptService.name);
  private dslSpecCache: string | null = null;
  private dslSpecPath: string | null = null;

  getDslSpec(): { content: string; path: string } {
    if (this.dslSpecCache && this.dslSpecPath) {
      return { content: this.dslSpecCache, path: this.dslSpecPath };
    }

    const candidates: string[] = [];
    if (process.env.DSL_SPEC_PATH) {
      candidates.push(path.resolve(process.env.DSL_SPEC_PATH));
    }
    try {
      candidates.push(require.resolve('md-topo/dsl-spec'));
    } catch {
      // ignore if package resolution differs in tests
    }
    candidates.push(
      path.resolve(process.cwd(), '..', 'md-topo', 'docs', 'DSL_SPEC.md'),
      path.resolve(__dirname, '..', '..', '..', '..', 'md-topo', 'docs', 'DSL_SPEC.md')
    );

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        this.dslSpecCache = fs.readFileSync(candidate, 'utf8');
        this.dslSpecPath = candidate;
        this.logger.log(
          `Loaded DSL_SPEC.md from ${candidate} (${this.dslSpecCache.length} chars)`
        );
        return { content: this.dslSpecCache, path: this.dslSpecPath };
      }
    }

    throw new Error(
      `未找到 md-topo 的 docs/DSL_SPEC.md，已尝试路径: ${candidates.join(', ')}`
    );
  }

  buildSystemPrompt(mode: DocMode): string {
    const { content: dslSpec } = this.getDslSpec();

    const modeInstructions =
      mode === 'dsl'
        ? [
            '当前工作模式：**纯 md-topo 拓扑图 / 流程图模式（TOPO）**。',
            '输出要求：',
            '1. 必须输出一个完整、可直接渲染的 ```mdtopo 代码块。',
            '2. 可在代码块前后附带 1~2 句简短中文说明（概述设计思路或修改点），但禁止输出多个 ```mdtopo 代码块。',
            '3. 如果用户提供了“当前已有源码”，请在保留原有合理结构与节点 ID 的基础上做增量修改，除非用户明确要求推倒重写。',
            '4. 严格遵守下方 DSL_SPEC 语法与反模式禁令（尤其：禁止花括号 {}、禁止节点文本含未加引号的括号/冒号、禁止重复声明同 ID、禁止使用未声明的端口名、禁止把 group 写进节点定义区）。',
          ].join('\n')
        : [
            '当前工作模式：**Markdown 技术文档模式（内嵌 ```mdtopo 代码块）**。',
            '输出要求：',
            '1. 直接输出结构清晰、排版专业、支持 GFM 表格与列表的中文 Markdown 技术文档，并在合适位置内嵌一个或多个 ```mdtopo 代码块。',
            '2. 不要把整篇 Markdown 文档再用外层 ```markdown 代码块包裹，直接输出 Markdown 正文即可。',
            '3. 如果用户提供了“当前已有文档源码”，请在其基础上按用户要求做增量修改、补充或优化。',
            '4. 文档中的每一个 ```mdtopo 代码块都必须 100% 严格遵守下方 DSL_SPEC 语法与反模式禁令。',
          ].join('\n');

    return [
      '你是 md-topo-studio 的专业架构绘图与技术文档助手，擅长用 md-topo DSL 绘制清晰、美观、零语法错误的网络拓扑图、系统架构图与业务流程图。',
      '',
      modeInstructions,
      '',
      '=== 以下是 md-topo 唯一权威语法规范（DSL_SPEC.md） ===',
      dslSpec,
    ].join('\n');
  }

  buildConversationMessages(params: {
    mode: DocMode;
    prompt: string;
    currentSource?: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    images?: ImageAttachmentDto[];
  }): ChatMessage[] {
    const messages: ChatMessage[] = [
      { role: 'system', content: this.buildSystemPrompt(params.mode) },
    ];

    if (params.history && params.history.length > 0) {
      // Keep recent 10 turns to control token budget
      const recent = params.history.slice(-10);
      for (const msg of recent) {
        if (msg.content?.trim()) {
          messages.push({ role: msg.role, content: msg.content });
        }
      }
    }

    const validImages = (params.images ?? [])
      .filter((img) => typeof img?.dataUrl === 'string' && img.dataUrl.startsWith('data:image/'))
      .slice(0, 4);

    const userPrompt =
      params.prompt.trim() ||
      (validImages.length > 0
        ? '请仔细参考我提供的图片，用 md-topo 准确还原绘制对应的拓扑图或流程图。'
        : '');

    const trimmedSource = params.currentSource?.trim();
    const textParts: string[] = [];
    if (trimmedSource) {
      const fenced =
        params.mode === 'dsl'
          ? `\`\`\`mdtopo\n${trimmedSource}\n\`\`\``
          : trimmedSource;
      textParts.push('【当前画布源码】', fenced, '');
    }
    if (validImages.length > 0) {
      textParts.push(
        '【参考图片说明】请仔细识别附带图片中的区域分组、层级排布、节点名称、连线方向/线型与文字标签，严格按照 md-topo 语法高保真还原。',
        ''
      );
    }
    textParts.push(trimmedSource ? '【本轮修改/生成需求】' : '【生成需求】', userPrompt);
    const fullText = textParts.join('\n');

    if (validImages.length > 0) {
      const parts: ChatContentPart[] = [{ type: 'text', text: fullText }];
      for (const img of validImages) {
        parts.push({
          type: 'image_url',
          image_url: { url: img.dataUrl },
        });
      }
      messages.push({ role: 'user', content: parts });
    } else {
      messages.push({ role: 'user', content: fullText });
    }

    return messages;
  }

  buildRepairPrompt(mode: DocMode, issues: ValidationIssue[]): string {
    const errorLines = issues
      .map((issue) => {
        const prefix =
          mode === 'markdown' ? `第 ${issue.blockIndex + 1} 个 mdtopo 代码块` : 'mdtopo 代码';
        const lineInfo = issue.line ? `（第 ${issue.line} 行）` : '';
        return `- ${prefix}${lineInfo}: ${issue.message}`;
      })
      .join('\n');

    return [
      '你上一轮输出的内容在调用 md-topo 的 parseDiagram() 校验时报错，请严格根据以下错误信息修复所有语法问题：',
      errorLines,
      '',
      mode === 'dsl'
        ? '请直接重新输出修复后的完整 ```mdtopo 代码块（确保完整可解析，不要省略未改动部分）。'
        : '请重新输出修复后的完整 Markdown 文档（保持文档内容完整，不要用外层 ```markdown 包裹，确保每个 ```mdtopo 代码块均可解析）。',
    ].join('\n');
  }
}
