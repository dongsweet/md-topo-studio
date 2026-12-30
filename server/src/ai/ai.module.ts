import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { DiagramService } from './diagram.service';
import { LlmService } from './llm.service';
import { PromptService } from './prompt.service';

@Module({
  controllers: [AiController],
  providers: [PromptService, LlmService, DiagramService],
  exports: [PromptService, LlmService, DiagramService],
})
export class AiModule {}
