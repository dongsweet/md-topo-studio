import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { LlmService } from '../ai/llm.service';
import { BUILTIN_GUARDRAIL_PROMPT } from '../ai/prompt.service';
import {
  AdminGuard,
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import type { UserRole } from '../auth/auth.types';
import {
  ProvidersService,
  type CreateProviderDto,
  type PromptSettingsDto,
  type UpdateProviderDto,
} from './providers.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(
    private readonly providersService: ProvidersService,
    private readonly authService: AuthService,
    private readonly llmService: LlmService
  ) {}

  // --- Providers ---

  @Get('providers')
  listProviders() {
    return this.providersService.listAdminProviders();
  }

  @Post('providers')
  createProvider(@Body() body: CreateProviderDto) {
    return this.providersService.createProvider(body);
  }

  @Patch('providers/:id')
  updateProvider(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateProviderDto
  ) {
    return this.providersService.updateProvider(id, body);
  }

  @Delete('providers/:id')
  async deleteProvider(@Param('id', ParseIntPipe) id: number) {
    await this.providersService.deleteProvider(id);
    return { ok: true };
  }

  @Post('providers/:id/fetch-models')
  async fetchAvailableModels(@Param('id', ParseIntPipe) id: number) {
    const provider = await this.providersService.getProviderRow(id);
    try {
      const models = await this.llmService.fetchAvailableModels(
        provider.base_url,
        provider.api_key
      );
      return { models };
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  // --- Models under Provider ---

  @Post('providers/:id/models')
  addModel(
    @Param('id', ParseIntPipe) providerId: number,
    @Body()
    body: {
      modelId: string;
      displayName?: string;
      enabled?: boolean;
      isDefault?: boolean;
    }
  ) {
    return this.providersService.addModelToProvider(providerId, body);
  }

  @Patch('models/:modelRowId')
  updateModel(
    @Param('modelRowId', ParseIntPipe) modelRowId: number,
    @Body()
    body: {
      modelId?: string;
      displayName?: string;
      enabled?: boolean;
      isDefault?: boolean;
    }
  ) {
    return this.providersService.updateModel(modelRowId, body);
  }

  @Delete('models/:modelRowId')
  async deleteModel(@Param('modelRowId', ParseIntPipe) modelRowId: number) {
    await this.providersService.deleteModel(modelRowId);
    return { ok: true };
  }

  @Post('models/:modelRowId/test')
  async testModel(@Param('modelRowId', ParseIntPipe) modelRowId: number) {
    const resolved =
      await this.providersService.resolveModelForAdminTest(modelRowId);
    const start = Date.now();
    try {
      const res = await this.llmService.streamChatCompletion(
        [{ role: 'user', content: 'Reply with OK only.' }],
        {
          baseUrl: resolved.baseUrl,
          model: resolved.modelId,
          apiKey: resolved.apiKey,
          protocol: resolved.protocol,
          temperature: 0,
        }
      );
      return {
        ok: true,
        latencyMs: Date.now() - start,
        protocol: resolved.protocol,
        model: res.model,
        sample: res.content.slice(0, 80),
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        protocol: resolved.protocol,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // --- Prompt & Guardrail Settings ---

  @Get('prompt-settings')
  async getPromptSettings() {
    const settings = await this.providersService.getPromptSettings();
    return {
      ...settings,
      builtinGuardrail: BUILTIN_GUARDRAIL_PROMPT,
    };
  }

  @Patch('prompt-settings')
  async updatePromptSettings(@Body() body: Partial<PromptSettingsDto>) {
    const settings = await this.providersService.updatePromptSettings(body);
    return {
      ...settings,
      builtinGuardrail: BUILTIN_GUARDRAIL_PROMPT,
    };
  }

  // --- Users ---

  @Get('users')
  listUsers() {
    return this.authService.listUsers();
  }

  @Post('users')
  createUser(
    @Body() body: { username: string; password: string; role?: UserRole }
  ) {
    return this.authService.createUser(body);
  }

  @Patch('users/:id')
  updateUser(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
    @Body() body: { role?: UserRole; enabled?: boolean; password?: string }
  ) {
    return this.authService.updateUser(id, req.user!.id, body);
  }

  @Delete('users/:id')
  async deleteUser(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest
  ) {
    await this.authService.deleteUser(id, req.user!.id);
    return { ok: true };
  }
}
