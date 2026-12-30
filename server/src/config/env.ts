import * as path from 'node:path';
import * as fs from 'node:fs';
import * as dotenv from 'dotenv';

// Load .env from server/ or studio root if present
const candidateEnvPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '..', '.env'),
  path.resolve(__dirname, '..', '..', '.env'),
  path.resolve(__dirname, '..', '..', '..', '.env'),
];

for (const envPath of candidateEnvPaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
  }
}

export interface ServerEnv {
  port: number;
  llmBaseUrl: string;
  llmModel: string;
  llmApiKey: string;
  maxRepairRounds: number;
  llmTimeoutMs: number;
  staticClientDir: string;
}

export function getServerEnv(): ServerEnv {
  const port = Number(process.env.PORT || 3001);
  const maxRepairRounds = Math.min(
    3,
    Math.max(0, Number(process.env.LLM_MAX_REPAIR_ROUNDS ?? 2))
  );
  const llmTimeoutMs = Math.max(
    10_000,
    Number(process.env.LLM_TIMEOUT_MS ?? 120_000)
  );

  const staticClientDir =
    process.env.STATIC_CLIENT_DIR ||
    path.resolve(__dirname, '..', '..', '..', 'client', 'dist');

  return {
    port: Number.isFinite(port) ? port : 3001,
    llmBaseUrl: (process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1').replace(
      /\/+$/,
      ''
    ),
    llmModel: process.env.LLM_MODEL || 'deepseek-chat',
    llmApiKey: process.env.LLM_API_KEY || '',
    maxRepairRounds: Number.isFinite(maxRepairRounds) ? maxRepairRounds : 2,
    llmTimeoutMs: Number.isFinite(llmTimeoutMs) ? llmTimeoutMs : 120_000,
    staticClientDir,
  };
}
