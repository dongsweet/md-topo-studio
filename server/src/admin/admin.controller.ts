import {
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
import {
  AdminGuard,
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import type { UserRole } from '../auth/auth.types';
import {
  ProvidersService,
  type ProviderInputDto,
} from './providers.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(
    private readonly providersService: ProvidersService,
    private readonly authService: AuthService,
    private readonly llmService: LlmService
  ) {}

  // --- LLM Providers ---

  @Get('providers')
  listProviders() {
    return this.providersService.listAdminProviders();
  }

  @Post('providers')
  createProvider(@Body() body: ProviderInputDto) {
    return this.providersService.createProvider(body);
  }

  @Patch('providers/:id')
  updateProvider(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Partial<ProviderInputDto>
  ) {
    return this.providersService.updateProvider(id, body);
  }

  @Delete('providers/:id')
  async deleteProvider(@Param('id', ParseIntPipe) id: number) {
    await this.providersService.deleteProvider(id);
    return { ok: true };
  }

  @Post('providers/:id/test')
  async testProvider(@Param('id', ParseIntPipe) id: number) {
    const provider = await this.providersService.getById(id);
    const start = Date.now();
    try {
      const res = await this.llmService.streamChatCompletion(
        [{ role: 'user', content: 'Reply with OK only.' }],
        {
          baseUrl: provider.base_url,
          model: provider.model,
          apiKey: provider.api_key,
          temperature: 0,
        }
      );
      return {
        ok: true,
        latencyMs: Date.now() - start,
        model: res.model,
        sample: res.content.slice(0, 80),
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : String(err),
      };
    }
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
