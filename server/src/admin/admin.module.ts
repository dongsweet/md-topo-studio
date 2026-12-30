import { Global, Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { ProvidersService } from './providers.service';
import { LlmService } from '../ai/llm.service';

@Global()
@Module({
  controllers: [AdminController],
  providers: [ProvidersService, LlmService],
  exports: [ProvidersService],
})
export class AdminModule {}
