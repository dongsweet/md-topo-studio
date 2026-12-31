import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { DocMode } from '../ai/ai.dto';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/auth.guard';
import { DocsService } from './docs.service';

@Controller('docs')
@UseGuards(JwtAuthGuard)
export class DocsController {
  constructor(private readonly docsService: DocsService) {}

  @Get()
  listDocs(@Req() req: AuthenticatedRequest) {
    return this.docsService.listUserDocs(req.user!.id);
  }

  @Post()
  createDoc(
    @Req() req: AuthenticatedRequest,
    @Body() body: { name?: string; mode?: DocMode; content?: string }
  ) {
    return this.docsService.createDoc(req.user!.id, body || {});
  }

  @Post('restore-builtins')
  restoreBuiltins(@Req() req: AuthenticatedRequest) {
    return this.docsService.restoreBuiltins(req.user!.id);
  }

  @Patch(':id')
  updateDoc(
    @Req() req: AuthenticatedRequest,
    @Param('id') docId: string,
    @Body() body: { name?: string; mode?: DocMode; content?: string }
  ) {
    return this.docsService.updateDoc(req.user!.id, docId, body || {});
  }

  @Post(':id/duplicate')
  duplicateDoc(
    @Req() req: AuthenticatedRequest,
    @Param('id') docId: string
  ) {
    return this.docsService.duplicateDoc(req.user!.id, docId);
  }

  @Delete(':id')
  async deleteDoc(
    @Req() req: AuthenticatedRequest,
    @Param('id') docId: string
  ) {
    await this.docsService.deleteDoc(req.user!.id, docId);
    return { ok: true };
  }

  @Get(':id/messages')
  listMessages(
    @Req() req: AuthenticatedRequest,
    @Param('id') docId: string
  ) {
    return this.docsService.listDocMessages(req.user!.id, docId);
  }

  @Delete(':id/messages')
  async clearMessages(
    @Req() req: AuthenticatedRequest,
    @Param('id') docId: string
  ) {
    await this.docsService.clearDocMessages(req.user!.id, docId);
    return { ok: true };
  }
}
