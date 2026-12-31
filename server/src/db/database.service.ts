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
      CREATE TABLE IF NOT EXISTS api_providers (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        base_url TEXT NOT NULL,
        api_key TEXT NOT NULL,
        protocol TEXT NOT NULL DEFAULT 'openai-chat',
        temperature DOUBLE PRECISION NOT NULL DEFAULT 0.2,
        max_repair_rounds INTEGER NOT NULL DEFAULT 2,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.query(`
      CREATE TABLE IF NOT EXISTS api_models (
        id SERIAL PRIMARY KEY,
        provider_id INTEGER NOT NULL REFERENCES api_providers(id) ON DELETE CASCADE,
        model_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (provider_id, model_id)
      );
    `);

    await this.query(`
      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.query(`
      CREATE TABLE IF NOT EXISTS user_documents (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'dsl',
        content TEXT NOT NULL DEFAULT '',
        builtin_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.query(`
      CREATE INDEX IF NOT EXISTS idx_user_documents_user_id
      ON user_documents(user_id, updated_at DESC);
    `);

    await this.query(`
      CREATE TABLE IF NOT EXISTS chat_messages (
        id SERIAL PRIMARY KEY,
        doc_id TEXT NOT NULL REFERENCES user_documents(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        images_json JSONB,
        generated_code TEXT,
        previous_code TEXT,
        mode TEXT,
        refused BOOLEAN NOT NULL DEFAULT FALSE,
        repaired BOOLEAN NOT NULL DEFAULT FALSE,
        repair_rounds INTEGER NOT NULL DEFAULT 0,
        valid BOOLEAN,
        validation_issues_json JSONB,
        model TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.query(`
      CREATE INDEX IF NOT EXISTS idx_chat_messages_doc_id
      ON chat_messages(doc_id, id ASC);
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

    // 2. Auto-migrate legacy llm_providers rows if api_providers is empty
    const providerCountRes = await this.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM api_providers'
    );
    if (Number(providerCountRes.rows[0]?.count || 0) === 0) {
      const legacyExists = await this.query<{ exists: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = 'public' AND table_name = 'llm_providers'
         ) AS exists`
      );
      if (legacyExists.rows[0]?.exists) {
        const legacyRows = await this.query<{
          name: string;
          base_url: string;
          model: string;
          api_key: string;
          temperature: number;
          max_repair_rounds: number;
          enabled: boolean;
          is_default: boolean;
        }>('SELECT * FROM llm_providers ORDER BY id ASC');

        for (const r of legacyRows.rows) {
          const pRes = await this.query<{ id: number }>(
            `INSERT INTO api_providers (name, base_url, api_key, protocol, temperature, max_repair_rounds, enabled)
             VALUES ($1, $2, $3, 'openai-chat', $4, $5, $6)
             RETURNING id`,
            [r.name, r.base_url, r.api_key, r.temperature, r.max_repair_rounds, r.enabled]
          );
          await this.query(
            `INSERT INTO api_models (provider_id, model_id, display_name, enabled, is_default)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (provider_id, model_id) DO NOTHING`,
            [pRes.rows[0].id, r.model, r.name, r.enabled, r.is_default]
          );
        }
        if (legacyRows.rows.length > 0) {
          this.logger.log(
            `Migrated ${legacyRows.rows.length} legacy provider(s) into api_providers + api_models`
          );
        }
      }
    }

    // 3. Seed from .env if still empty and LLM_API_KEY is configured
    const afterCountRes = await this.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM api_providers'
    );
    if (Number(afterCountRes.rows[0]?.count || 0) === 0 && env.llmApiKey) {
      const pRes = await this.query<{ id: number }>(
        `INSERT INTO api_providers (name, base_url, api_key, protocol, temperature, max_repair_rounds, enabled)
         VALUES ($1, $2, $3, 'openai-chat', 0.2, $4, TRUE)
         RETURNING id`,
        ['Default Provider', env.llmBaseUrl, env.llmApiKey, env.maxRepairRounds]
      );
      await this.query(
        `INSERT INTO api_models (provider_id, model_id, display_name, enabled, is_default)
         VALUES ($1, $2, $3, TRUE, TRUE)`,
        [pRes.rows[0].id, env.llmModel, env.llmModel]
      );
      this.logger.log(`Seeded default provider & model from env: "${env.llmModel}"`);
    }
  }
}
