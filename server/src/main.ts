import 'reflect-metadata';
import * as fs from 'node:fs';
import * as path from 'node:path';
import express from 'express';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { getServerEnv } from './config/env';

async function bootstrap() {
  const env = getServerEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  const logger = new Logger('Bootstrap');

  app.enableCors({ origin: true, credentials: true });
  app.setGlobalPrefix('api');

  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.set('etag', false);
  expressApp.use(express.json({ limit: '20mb' }));
  expressApp.use(express.urlencoded({ extended: true, limit: '20mb' }));

  // Never cache dynamic API responses
  expressApp.use('/api', (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // In production / Docker, serve built React SPA from client/dist
  if (fs.existsSync(env.staticClientDir)) {
    logger.log(`Serving static frontend from ${env.staticClientDir}`);

    // Hashed assets are safe to cache long-term
    expressApp.use(
      '/assets',
      express.static(path.join(env.staticClientDir, 'assets'), {
        maxAge: '30d',
        immutable: true,
      })
    );

    // Other static files (favicon etc.) except index.html
    expressApp.use(
      express.static(env.staticClientDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          }
        },
      })
    );

    // SPA entrypoint: revalidate on every load so deployments take effect immediately
    expressApp.get(/^(?!\/api).*/, (_req: express.Request, res: express.Response) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(path.join(env.staticClientDir, 'index.html'));
    });
  }

  await app.listen(env.port, '0.0.0.0');
  logger.log(`md-topo-studio server running on http://0.0.0.0:${env.port}`);
}

bootstrap();
