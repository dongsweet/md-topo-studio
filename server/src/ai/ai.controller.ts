import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { getServerEnv } from '../config/env';
import type { GenerateRequestDto, ValidateRequestDto } from './ai.dto';
import { DiagramService } from './diagram.service';
import { PromptService } from './prompt.service';

@Controller()
export class AiController {
  constructor(
    private readonly diagramService: DiagramService,
    private readonly promptService: PromptService
  ) {}

  @Get('health')
  getHealth() {
    const env = getServerEnv();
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
      hasDefaultKey: Boolean(env.llmApiKey),
      defaultBaseUrl: env.llmBaseUrl,
      defaultModel: env.llmModel,
      maxRepairRounds: env.maxRepairRounds,
    };
  }

  @Post('ai/validate')
  validate(@Body() body: ValidateRequestDto) {
    if (!body || typeof body.source !== 'string') {
      throw new BadRequestException('缺少 source 字段');
    }
    const mode = body.mode === 'markdown' ? 'markdown' : 'dsl';
    return this.diagramService.validateSource(body.source, mode);
  }

  @Post('ai/generate')
  async generate(
    @Body() body: GenerateRequestDto,
    @Req() req: Request,
    @Res() res: Response
  ) {
    if (!body || !body.prompt?.trim()) {
      throw new BadRequestException('请输入画图或修改描述（prompt）');
    }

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
        { ...body, mode },
        {
          onStatus: (status) => writeEvent('status', status),
          onDelta: (chunk) => writeEvent('delta', { content: chunk }),
        },
        abortController.signal
      );

      writeEvent('result', result);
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
