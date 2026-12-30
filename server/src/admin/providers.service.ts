import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../db/database.service';

export interface ProviderRow {
  id: number;
  name: string;
  base_url: string;
  model: string;
  api_key: string;
  temperature: number;
  max_repair_rounds: number;
  enabled: boolean;
  is_default: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** Safe model item exposed to foreground chat dropdown (NO apiKey / baseUrl) */
export interface PublicModelDto {
  id: number;
  name: string;
  model: string;
  isDefault: boolean;
  maxRepairRounds: number;
}

/** Admin view of provider (apiKey is masked, never returned in plaintext) */
export interface AdminProviderDto {
  id: number;
  name: string;
  baseUrl: string;
  model: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  temperature: number;
  maxRepairRounds: number;
  enabled: boolean;
  isDefault: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface ProviderInputDto {
  name: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  temperature?: number;
  maxRepairRounds?: number;
  enabled?: boolean;
  isDefault?: boolean;
  sortOrder?: number;
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '****';
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-4)}`;
}

@Injectable()
export class ProvidersService {
  constructor(private readonly db: DatabaseService) {}

  async listEnabledModels(): Promise<PublicModelDto[]> {
    const res = await this.db.query<ProviderRow>(
      `SELECT id, name, model, is_default, max_repair_rounds
       FROM llm_providers
       WHERE enabled = TRUE
       ORDER BY is_default DESC, sort_order ASC, id ASC`
    );
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      model: r.model,
      isDefault: r.is_default,
      maxRepairRounds: r.max_repair_rounds,
    }));
  }

  async resolveEnabledProvider(providerId?: number): Promise<ProviderRow> {
    if (typeof providerId === 'number' && Number.isFinite(providerId)) {
      const res = await this.db.query<ProviderRow>(
        'SELECT * FROM llm_providers WHERE id = $1 AND enabled = TRUE LIMIT 1',
        [providerId]
      );
      if (res.rows[0]) return res.rows[0];
      throw new BadRequestException('所选模型不可用或已被管理员禁用，请重新选择模型');
    }

    const res = await this.db.query<ProviderRow>(
      `SELECT * FROM llm_providers
       WHERE enabled = TRUE
       ORDER BY is_default DESC, sort_order ASC, id ASC
       LIMIT 1`
    );
    if (!res.rows[0]) {
      throw new BadRequestException(
        '管理员尚未配置可用的大模型，请先由管理员进入「管理后台」添加模型通道'
      );
    }
    return res.rows[0];
  }

  async listAdminProviders(): Promise<AdminProviderDto[]> {
    const res = await this.db.query<ProviderRow>(
      'SELECT * FROM llm_providers ORDER BY is_default DESC, sort_order ASC, id ASC'
    );
    return res.rows.map((r) => this.toAdminDto(r));
  }

  async getById(id: number): Promise<ProviderRow> {
    const res = await this.db.query<ProviderRow>(
      'SELECT * FROM llm_providers WHERE id = $1 LIMIT 1',
      [id]
    );
    if (!res.rows[0]) {
      throw new NotFoundException('模型配置不存在');
    }
    return res.rows[0];
  }

  async createProvider(input: ProviderInputDto): Promise<AdminProviderDto> {
    const name = input.name?.trim();
    const baseUrl = input.baseUrl?.trim().replace(/\/+$/, '');
    const model = input.model?.trim();
    const apiKey = input.apiKey?.trim();

    if (!name || !baseUrl || !model || !apiKey) {
      throw new BadRequestException(
        '请完整填写显示名称、Base URL、Model 名称和 API Key'
      );
    }

    const temperature = this.clampTemperature(input.temperature, 0.2);
    const maxRepairRounds = this.clampRepairRounds(input.maxRepairRounds, 2);
    const enabled = input.enabled !== false;
    const sortOrder = Number.isFinite(input.sortOrder)
      ? Number(input.sortOrder)
      : 0;

    // If no providers exist yet, make this one default automatically
    const countRes = await this.db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM llm_providers'
    );
    const isDefault =
      Boolean(input.isDefault) || Number(countRes.rows[0]?.count || 0) === 0;

    if (isDefault) {
      await this.db.query('UPDATE llm_providers SET is_default = FALSE');
    }

    const res = await this.db.query<ProviderRow>(
      `INSERT INTO llm_providers
         (name, base_url, model, api_key, temperature, max_repair_rounds, enabled, is_default, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        name,
        baseUrl,
        model,
        apiKey,
        temperature,
        maxRepairRounds,
        enabled,
        isDefault,
        sortOrder,
      ]
    );

    return this.toAdminDto(res.rows[0]);
  }

  async updateProvider(
    id: number,
    input: Partial<ProviderInputDto>
  ): Promise<AdminProviderDto> {
    const existing = await this.getById(id);

    const name = input.name !== undefined ? input.name.trim() : existing.name;
    const baseUrl =
      input.baseUrl !== undefined
        ? input.baseUrl.trim().replace(/\/+$/, '')
        : existing.base_url;
    const model = input.model !== undefined ? input.model.trim() : existing.model;
    // Only overwrite API key if admin provided a non-empty new key
    const apiKey = input.apiKey?.trim() ? input.apiKey.trim() : existing.api_key;
    const temperature = this.clampTemperature(
      input.temperature,
      existing.temperature
    );
    const maxRepairRounds = this.clampRepairRounds(
      input.maxRepairRounds,
      existing.max_repair_rounds
    );
    const enabled =
      typeof input.enabled === 'boolean' ? input.enabled : existing.enabled;
    const isDefault =
      typeof input.isDefault === 'boolean'
        ? input.isDefault
        : existing.is_default;
    const sortOrder =
      typeof input.sortOrder === 'number' && Number.isFinite(input.sortOrder)
        ? input.sortOrder
        : existing.sort_order;

    if (!name || !baseUrl || !model) {
      throw new BadRequestException('显示名称、Base URL 和 Model 不能为空');
    }

    if (isDefault) {
      await this.db.query(
        'UPDATE llm_providers SET is_default = FALSE WHERE id <> $1',
        [id]
      );
    }

    const res = await this.db.query<ProviderRow>(
      `UPDATE llm_providers
       SET name = $1,
           base_url = $2,
           model = $3,
           api_key = $4,
           temperature = $5,
           max_repair_rounds = $6,
           enabled = $7,
           is_default = $8,
           sort_order = $9,
           updated_at = NOW()
       WHERE id = $10
       RETURNING *`,
      [
        name,
        baseUrl,
        model,
        apiKey,
        temperature,
        maxRepairRounds,
        enabled,
        isDefault,
        sortOrder,
        id,
      ]
    );

    return this.toAdminDto(res.rows[0]);
  }

  async deleteProvider(id: number): Promise<void> {
    const res = await this.db.query('DELETE FROM llm_providers WHERE id = $1', [
      id,
    ]);
    if (res.rowCount === 0) {
      throw new NotFoundException('模型配置不存在');
    }
  }

  private toAdminDto(row: ProviderRow): AdminProviderDto {
    return {
      id: row.id,
      name: row.name,
      baseUrl: row.base_url,
      model: row.model,
      apiKeyMasked: maskApiKey(row.api_key),
      hasApiKey: Boolean(row.api_key),
      temperature: row.temperature,
      maxRepairRounds: row.max_repair_rounds,
      enabled: row.enabled,
      isDefault: row.is_default,
      sortOrder: row.sort_order,
      updatedAt: row.updated_at,
    };
  }

  private clampTemperature(val: number | undefined, fallback: number): number {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    return Math.min(1.5, Math.max(0, Math.round(val * 10) / 10));
  }

  private clampRepairRounds(val: number | undefined, fallback: number): number {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    return Math.min(3, Math.max(0, Math.round(val)));
  }
}
