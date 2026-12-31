import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { DiagramService } from './diagram.service';
import { LayoutAuditService } from './layout-audit.service';
import { LlmService } from './llm.service';
import { PromptService } from './prompt.service';

@Module({
  controllers: [AiController],
  providers: [PromptService, LlmService, LayoutAuditService, DiagramService],
  exports: [PromptService, LlmService, LayoutAuditService, DiagramService],
})
export class AiModule {}
