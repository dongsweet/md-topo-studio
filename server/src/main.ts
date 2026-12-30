import 'reflect-metadata';
import * as fs from 'node:fs';
import * as path from 'node:path';
import express from 'express';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { getServerEnv } from './config/env';

async function bootstrap() {
  const env = getServerEnv();
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  app.enableCors({ origin: true, credentials: true });
  app.setGlobalPrefix('api');

  // In production / Docker, serve built React SPA from client/dist
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.use(express.json({ limit: '20mb' }));

  if (fs.existsSync(env.staticClientDir)) {
    logger.log(`Serving static frontend from ${env.staticClientDir}`);
    expressApp.use(express.static(env.staticClientDir));
    expressApp.get(/^(?!\/api).*/, (_req: express.Request, res: express.Response) => {
      res.sendFile(path.join(env.staticClientDir, 'index.html'));
    });
  }

  await app.listen(env.port, '0.0.0.0');
  logger.log(`md-topo-studio server running on http://0.0.0.0:${env.port}`);
}

bootstrap();
