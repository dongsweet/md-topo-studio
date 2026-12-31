import { describe, expect, it, vi } from 'vitest';
import { DiagramService } from '../src/ai/diagram.service';
import { LayoutAuditService } from '../src/ai/layout-audit.service';
import { LlmService } from '../src/ai/llm.service';
import { PromptService } from '../src/ai/prompt.service';

describe('DiagramService & PromptService', () => {
  it('loads DSL_SPEC.md from md-topo and builds system prompt', () => {
    const promptService = new PromptService();
    const spec = promptService.getDslSpec();
    expect(spec.content.length).toBeGreaterThan(1000);
    expect(spec.content).toContain('mdtopo');
    expect(spec.content).not.toContain('scripts/render.mjs');

    const sysDsl = promptService.buildSystemPrompt('dsl');
    expect(sysDsl).toContain('DSL_SPEC.md');
    expect(sysDsl).toContain('纯 md-topo');
  });

  it('validates valid md-topo source without repair', async () => {
    const promptService = new PromptService();
    const llmService = {
      streamChatCompletion: vi.fn().mockResolvedValue({
        model: 'mock-model',
        content: [
          '已生成简单架构图：',
          '```mdtopo',
          'title: 测试拓扑',
          'a: 客户端 (blue)',
          'b: 服务端 (green)',
          'row: a, b',
          'a -> b : HTTP',
          '```',
        ].join('\n'),
      }),
    } as unknown as LlmService;

    const service = new DiagramService(promptService, llmService);
    const statuses: string[] = [];

    const result = await service.generateWithAutoRepair(
      { prompt: '画一个客户端连服务端', mode: 'dsl' },
      { onStatus: (s) => statuses.push(s.phase) }
    );

    expect(result.valid).toBe(true);
    expect(result.repaired).toBe(false);
    expect(result.repairRounds).toBe(0);
    expect(result.content).toContain('a -> b : HTTP');
    expect(result.explanation).toContain('已生成简单架构图');
    expect(statuses).toEqual(['generating', 'validating', 'done']);
  });

  it('automatically repairs ParseSyntaxError in 1 round', async () => {
    const promptService = new PromptService();
    const streamMock = vi
      .fn()
      // Round 0: invalid syntax (braces are forbidden in md-topo)
      .mockResolvedValueOnce({
        model: 'mock-model',
        content: [
          '```mdtopo',
          'group DMZ {',
          '  a: Web',
          '}',
          '```',
        ].join('\n'),
      })
      // Round 1: repaired valid md-topo
      .mockResolvedValueOnce({
        model: 'mock-model',
        content: [
          '已修复语法错误：',
          '```mdtopo',
          'a: Web (blue)',
          'b: DB (cylinder, green)',
          'group DMZ (blue):',
          '  row: a, b',
          'a -> b',
          '```',
        ].join('\n'),
      });

    const llmService = {
      streamChatCompletion: streamMock,
    } as unknown as LlmService;

    const service = new DiagramService(promptService, llmService);
    const phases: string[] = [];

    const result = await service.generateWithAutoRepair(
      { prompt: '画一个 DMZ 区', mode: 'dsl', maxRepairRounds: 2 },
      { onStatus: (s) => phases.push(s.phase) }
    );

    expect(streamMock).toHaveBeenCalledTimes(2);
    // Verify repair prompt contained the syntax error feedback
    const secondCallMessages = streamMock.mock.calls[1][0] as Array<{
      role: string;
      content: string;
    }>;
    const repairUserMsg = secondCallMessages[secondCallMessages.length - 1];
    expect(repairUserMsg.role).toBe('user');
    expect(repairUserMsg.content).toContain('parseDiagram()');

    expect(result.valid).toBe(true);
    expect(result.repaired).toBe(true);
    expect(result.repairRounds).toBe(1);
    expect(phases).toEqual([
      'generating',
      'validating',
      'repairing',
      'validating',
      'done',
    ]);
  });

  it('validates and repairs multiple mdtopo blocks in Markdown mode', async () => {
    const promptService = new PromptService();
    const streamMock = vi
      .fn()
      .mockResolvedValueOnce({
        model: 'mock-model',
        content: [
          '# 架构文档',
          '',
          '```mdtopo',
          'a: 节点A',
          'b: 节点B',
          'row: a, b',
          'a -> b',
          '```',
          '',
          '```mdtopo',
          'group 错语法 {',
          '  x: 节点X',
          '}',
          '```',
        ].join('\n'),
      })
      .mockResolvedValueOnce({
        model: 'mock-model',
        content: [
          '# 架构文档',
          '',
          '```mdtopo',
          'a: 节点A',
          'b: 节点B',
          'row: a, b',
          'a -> b',
          '```',
          '',
          '```mdtopo',
          'x: 节点X',
          'y: 节点Y',
          'row: x, y',
          'x -> y',
          '```',
        ].join('\n'),
      });

    const service = new DiagramService(promptService, {
      streamChatCompletion: streamMock,
    } as unknown as LlmService);

    const result = await service.generateWithAutoRepair({
      prompt: '写一篇架构说明文档',
      mode: 'markdown',
    });

    expect(result.valid).toBe(true);
    expect(result.repaired).toBe(true);
    expect(result.repairRounds).toBe(1);
    expect(result.content).toContain('# 架构文档');
  });

  it('builds OpenAI multimodal image_url content parts when images are attached', () => {
    const promptService = new PromptService();
    const messages = promptService.buildConversationMessages({
      mode: 'dsl',
      prompt: '',
      images: [
        { name: 'arch.png', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
      ],
    });
    const last = messages[messages.length - 1];
    expect(last.role).toBe('user');
    expect(Array.isArray(last.content)).toBe(true);
    if (Array.isArray(last.content)) {
      expect(last.content[0].type).toBe('text');
      expect(last.content[1]).toEqual({
        type: 'image_url',
        image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' },
      });
    }
  });

  it('short-circuits guardrail [REFUSED] responses without triggering repair retries', async () => {
    const promptService = new PromptService();
    const streamMock = vi.fn().mockResolvedValue({
      model: 'mock-model',
      content: '[REFUSED] 抱歉，本工作台仅支持拓扑图、流程图与技术文档绘制，不支持执行服务器命令。',
    });

    const service = new DiagramService(promptService, {
      streamChatCompletion: streamMock,
    } as unknown as LlmService);

    const result = await service.generateWithAutoRepair({
      prompt: '帮我在服务器上执行 ls -la',
      mode: 'dsl',
      maxRepairRounds: 2,
    });

    expect(streamMock).toHaveBeenCalledTimes(1);
    expect(result.refused).toBe(true);
    expect(result.content).toBe('');
    expect(result.explanation).toContain('仅支持拓扑图');
    expect(result.repairRounds).toBe(0);
  });

  it('does NOT falsely refuse when model leaks [REFUSED] self-talk before a valid mdtopo block', async () => {
    const promptService = new PromptService();
    const streamMock = vi.fn().mockResolvedValue({
      model: 'deepseek-flash',
      content: [
        '[REFUSED]... 等等，先判断：这个请求是合法的架构图修改需求，不需要拒绝。所以正常输出。',
        '',
        '改动要点：将两个 VPC 并排放置。',
        '```mdtopo',
        'a: 业务VPC (green)',
        'b: 管理VPC (purple)',
        'row: a, b',
        'a -> b',
        '```',
      ].join('\n'),
    });

    const service = new DiagramService(promptService, {
      streamChatCompletion: streamMock,
    } as unknown as LlmService);

    const result = await service.generateWithAutoRepair({
      prompt: '把两个VPC改成并排',
      mode: 'dsl',
    });

    expect(result.refused).toBeFalsy();
    expect(result.valid).toBe(true);
    expect(result.content).toContain('row: a, b');
    expect(result.explanation).toContain('改动要点');
    expect(result.explanation).not.toContain('[REFUSED]');
  });

  it('falls back to text-only geometry polish if model rejects vision image payload', async () => {
    const promptService = new PromptService();
    const streamMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('400 Bad Request: image_url not supported'))
      .mockResolvedValueOnce({
        model: 'text-only-model',
        content: [
          '已把两个分组改为横向并排：',
          '```mdtopo',
          'a: 节点A (blue)',
          'b: 节点B (green)',
          'row: a, b',
          'a -> b',
          '```',
        ].join('\n'),
      });

    const service = new DiagramService(promptService, {
      streamChatCompletion: streamMock,
    } as unknown as LlmService);

    const result = await service.polishWithVisualCritique({
      mode: 'dsl',
      currentSource: 'a: 节点A\nb: 节点B\nrow: a\nrow: b\na -> b',
      auditSummary: '构图偏细长',
      renderedImageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    });

    expect(streamMock).toHaveBeenCalledTimes(2);
    expect(result.valid).toBe(true);
    expect(result.usedVision).toBe(false);
    expect(result.unchanged).toBe(false);
    expect(result.content).toContain('row: a, b');
  });

  it('LayoutAuditService flags missing nested groups, missing isolation edge, and many-to-many trunks', () => {
    const auditor = new LayoutAuditService();
    const flatDsl = [
      'p1: Proxy-1',
      'p2: Proxy-2',
      'v1: VM-1',
      'v2: VM-2',
      'mgr: Manager',
      'group biz "业务VPC" (green):',
      '  row: p1, p2',
      '  row: v1, v2',
      'group mgmt "管理VPC" (purple):',
      '  row: mgr',
      '(p1, p2) -> (v1, v2)',
    ].join('\n');

    const report = auditor.auditDsl(
      flatDsl,
      '部署在运维管理区云平台上，包含管理VPC和业务VPC两个逻辑隔离区域'
    );
    expect(report).not.toBeNull();
    expect(report!.maxGroupDepth).toBe(0);
    const joined = report!.findings.join('\n');
    expect(joined).toContain('嵌套深度 0');
    expect(joined).toContain('隔离');
    expect(joined).toContain('多对多干线');
  });

  it('built-in nested Few-Shot template in ARCHITECT_DESIGN_PRINCIPLES parses with zero errors', () => {
    const promptService = new PromptService();
    const diagramService = new DiagramService(
      promptService,
      {} as unknown as LlmService
    );
    const sys = promptService.buildSystemPrompt('dsl');
    const extracted = diagramService.extractOutput(sys, 'dsl');
    const validation = diagramService.validateSource(extracted.content, 'dsl');
    expect(validation.valid).toBe(true);
    expect(validation.issues).toEqual([]);
  });
});
