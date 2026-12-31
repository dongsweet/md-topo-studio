import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ProvidersService } from '../admin/providers.service';
import { JwtAuthGuard } from '../auth/auth.guard';
import { DatabaseService } from '../db/database.service';
import type { GenerateRequestDto, ValidateRequestDto } from './ai.dto';
import { DiagramService } from './diagram.service';
import { PromptService } from './prompt.service';

@Controller()
export class AiController {
  constructor(
    private readonly diagramService: DiagramService,
    private readonly promptService: PromptService,
    private readonly providersService: ProvidersService,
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
    @Req() req: Request,
    @Res() res: Response
  ) {
    const hasImages = Array.isArray(body?.images) && body.images.length > 0;
    if (!body || (!body.prompt?.trim() && !hasImages)) {
      throw new BadRequestException('请输入画图描述或拖入参考图片');
    }

    const selectedModelId = body.modelId ?? body.providerId;
    const resolved =
      await this.providersService.resolveEnabledModel(selectedModelId);
    const promptSettings = await this.providersService.getPromptSettings();
    const mode = body.mode === 'markdown' ? 'markdown' : 'dsl';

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

      writeEvent('result', {
        ...result,
        model: `${resolved.providerName} / ${resolved.displayName}`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      writeEvent('error', { message });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  }
}
