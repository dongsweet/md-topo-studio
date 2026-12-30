import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, type QueryResult, type QueryResultRow } from 'pg';
import * as bcrypt from 'bcryptjs';
import { getServerEnv } from '../config/env';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool: Pool | null = null;
  private ready = false;

  async onModuleInit(): Promise<void> {
    const env = getServerEnv();
    this.pool = new Pool({
      connectionString: env.databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });

    await this.initSchema();
    await this.seedDefaults();
    this.ready = true;
    this.logger.log('PostgreSQL connected and schema initialized');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  isReady(): boolean {
    return this.ready;
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<QueryResult<T>> {
    if (!this.pool) {
      throw new Error('数据库尚未初始化');
    }
    return this.pool.query<T>(text, params);
  }

  private async initSchema(): Promise<void> {
    await this.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.query(`
      CREATE TABLE IF NOT EXISTS llm_providers (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        base_url TEXT NOT NULL,
        model TEXT NOT NULL,
        api_key TEXT NOT NULL,
        temperature DOUBLE PRECISION NOT NULL DEFAULT 0.2,
        max_repair_rounds INTEGER NOT NULL DEFAULT 2,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  private async seedDefaults(): Promise<void> {
    const env = getServerEnv();

    // 1. Seed initial admin user if users table is empty
    const userCountRes = await this.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM users'
    );
    if (Number(userCountRes.rows[0]?.count || 0) === 0) {
      const hash = await bcrypt.hash(env.adminPassword, 10);
      await this.query(
        `INSERT INTO users (username, password_hash, role, enabled)
         VALUES ($1, $2, 'admin', TRUE)`,
        [env.adminUsername, hash]
      );
      this.logger.log(`Seeded default admin user: "${env.adminUsername}"`);
    }

    // 2. Seed initial LLM provider from .env if llm_providers table is empty and LLM_API_KEY is set
    const providerCountRes = await this.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM llm_providers'
    );
    if (Number(providerCountRes.rows[0]?.count || 0) === 0 && env.llmApiKey) {
      await this.query(
        `INSERT INTO llm_providers
           (name, base_url, model, api_key, temperature, max_repair_rounds, enabled, is_default, sort_order)
         VALUES ($1, $2, $3, $4, 0.2, $5, TRUE, TRUE, 0)`,
        [
          env.llmModel,
          env.llmBaseUrl,
          env.llmModel,
          env.llmApiKey,
          env.maxRepairRounds,
        ]
      );
      this.logger.log(`Seeded default LLM provider from env: "${env.llmModel}"`);
    }
  }
}
