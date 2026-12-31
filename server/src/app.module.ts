import { Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module';
import { AiModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './db/database.module';
import { DocsModule } from './docs/docs.module';

@Module({
  imports: [DatabaseModule, AuthModule, DocsModule, AdminModule, AiModule],
})
export class AppModule {}
