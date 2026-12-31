import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Logger,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { ProvidersService } from '../admin/providers.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/auth.guard';
import { DatabaseService } from '../db/database.service';
import { DocsService } from '../docs/docs.service';
import type { GenerateRequestDto, ValidateRequestDto } from './ai.dto';
import { DiagramService } from './diagram.service';
import { PromptService } from './prompt.service';

@Controller()
export class AiController {
  private readonly logger = new Logger(AiController.name);

  constructor(
    private readonly diagramService: DiagramService,
    private readonly promptService: PromptService,
    private readonly providersService: ProvidersService,
    private readonly docsService: DocsService,
    private readonly db: DatabaseService
  ) {}

  @Get('health')
  getHealth() {
    let dslSpecLoaded = false;
    let dslSpecLength = 0;
    try {
      const spec = this.promptService.getDslSpec();
      dslSpecLoaded = true;
      dslSpecLength = spec.content.length;
    } catch {
      dslSpecLoaded = false;
    }

    return {
      status: 'ok',
      dslSpecLoaded,
      dslSpecLength,
      dbConnected: this.db.isReady(),
    };
  }

  /** Foreground model dropdown: returns only enabled models configured by admin */
  @UseGuards(JwtAuthGuard)
  @Get('models')
  listEnabledModels() {
    return this.providersService.listEnabledModels();
  }

  @Post('ai/validate')
  validate(@Body() body: ValidateRequestDto) {
    if (!body || typeof body.source !== 'string') {
      throw new BadRequestException('缺少 source 字段');
    }
    const mode = body.mode === 'markdown' ? 'markdown' : 'dsl';
    return this.diagramService.validateSource(body.source, mode);
  }

  @UseGuards(JwtAuthGuard)
  @Post('ai/generate')
  async generate(
    @Body() body: GenerateRequestDto,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response
  ) {
    const hasImages = Array.isArray(body?.images) && body.images.length > 0;
    if (!body || (!body.prompt?.trim() && !hasImages)) {
      throw new BadRequestException('请输入画图描述或拖入参考图片');
    }

    const userId = req.user!.id;
    const docId = body.docId?.trim() || undefined;
    const previousSource = body.currentSource;

    const selectedModelId = body.modelId ?? body.providerId;
    const resolved =
      await this.providersService.resolveEnabledModel(selectedModelId);
    const promptSettings = await this.providersService.getPromptSettings();
    const mode = body.mode === 'markdown' ? 'markdown' : 'dsl';

    this.logger.log(
      `AI generate request: user=${userId} docId=${docId ?? 'none'} mode=${mode} model=${resolved.providerName}/${resolved.modelId}`
    );

    // Persist the user's turn immediately if bound to a cloud document
    if (docId) {
      const displayPrompt =
        body.prompt?.trim() ||
        (hasImages
          ? `请参考这 ${body.images!.length} 张图片照着绘制拓扑图`
          : '');
      await this.docsService.appendUserMessage(
        userId,
        docId,
        displayPrompt,
        body.images
      );
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const result = await this.diagramService.generateWithAutoRepair(
        {
          prompt: body.prompt || '',
          mode,
          currentSource: body.currentSource,
          history: body.history,
          images: body.images,
          guardrailEnabled: promptSettings.guardrailEnabled,
          extraSystemPrompt: promptSettings.extraSystemPrompt,
          llmConfig: {
            baseUrl: resolved.baseUrl,
            model: resolved.modelId,
            apiKey: resolved.apiKey,
            protocol: resolved.protocol,
            temperature: resolved.temperature,
          },
          maxRepairRounds: resolved.maxRepairRounds,
        },
        {
          onStatus: (status) => writeEvent('status', status),
          onDelta: (chunk) => writeEvent('delta', { content: chunk }),
        },
        abortController.signal
      );

      const displayModel = `${resolved.providerName} / ${resolved.displayName}`;
      const explanation =
        result.explanation ||
        (result.mode === 'dsl'
          ? '已根据你的描述更新拓扑图源码并刷新预览。'
          : '已生成并应用 Markdown 技术文档。');

      if (docId) {
        await this.docsService.appendAssistantMessage(userId, docId, {
          content: explanation,
          generatedCode: result.refused ? undefined : result.content,
          previousCode: result.refused ? undefined : previousSource,
          mode: result.mode,
          refused: result.refused,
          repaired: result.repaired,
          repairRounds: result.repairRounds,
          valid: result.valid,
          validationIssues: result.validationIssues,
          model: displayModel,
        });

        if (!result.refused && result.content) {
          await this.docsService.updateDoc(userId, docId, {
            content: result.content,
          });
        }
      }

      writeEvent('result', {
        ...result,
        explanation,
        model: displayModel,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (docId && !abortController.signal.aborted) {
        try {
          await this.docsService.appendAssistantMessage(userId, docId, {
            content: `生成失败：${message}`,
          });
        } catch {
          // ignore persistence errors on failure
        }
      }
      writeEvent('error', { message });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  }
}
