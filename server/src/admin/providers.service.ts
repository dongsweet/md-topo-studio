import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ApiProtocol } from '../ai/ai.dto';
import { DatabaseService } from '../db/database.service';

export interface ApiProviderRow {
  id: number;
  name: string;
  base_url: string;
  api_key: string;
  protocol: ApiProtocol;
  temperature: number;
  max_repair_rounds: number;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiModelRow {
  id: number;
  provider_id: number;
  model_id: string;
  display_name: string;
  enabled: boolean;
  is_default: boolean;
  sort_order: number;
  created_at: string;
}

export interface ResolvedModelWithProvider {
  modelRowId: number;
  modelId: string;
  displayName: string;
  providerId: number;
  providerName: string;
  baseUrl: string;
  apiKey: string;
  protocol: ApiProtocol;
  temperature: number;
  maxRepairRounds: number;
}

/** Safe foreground dropdown model item (NO apiKey / baseUrl) */
export interface PublicModelDto {
  id: number;
  providerName: string;
  name: string;
  model: string;
  isDefault: boolean;
  maxRepairRounds: number;
}

export interface AdminModelDto {
  id: number;
  providerId: number;
  modelId: string;
  displayName: string;
  enabled: boolean;
  isDefault: boolean;
  sortOrder: number;
}

export interface AdminProviderDto {
  id: number;
  name: string;
  baseUrl: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  protocol: ApiProtocol;
  temperature: number;
  maxRepairRounds: number;
  enabled: boolean;
  models: AdminModelDto[];
  updatedAt: string;
}

export interface CreateProviderDto {
  name: string;
  baseUrl: string;
  apiKey: string;
  protocol?: ApiProtocol;
  temperature?: number;
  maxRepairRounds?: number;
  enabled?: boolean;
  initialModels?: string[];
}

export interface UpdateProviderDto {
  name?: string;
  baseUrl?: string;
  apiKey?: string;
  protocol?: ApiProtocol;
  temperature?: number;
  maxRepairRounds?: number;
  enabled?: boolean;
}

export interface PromptSettingsDto {
  guardrailEnabled: boolean;
  extraSystemPrompt: string;
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '••••';
  return `${trimmed.slice(0, 6)}••••••••••••••••${trimmed.slice(-4)}`;
}

@Injectable()
export class ProvidersService {
  constructor(private readonly db: DatabaseService) {}

  // --- Foreground ---

  async listEnabledModels(): Promise<PublicModelDto[]> {
    const res = await this.db.query<{
      id: number;
      provider_name: string;
      display_name: string;
      model_id: string;
      is_default: boolean;
      max_repair_rounds: number;
    }>(
      `SELECT m.id,
              p.name AS provider_name,
              m.display_name,
              m.model_id,
              m.is_default,
              p.max_repair_rounds
       FROM api_models m
       JOIN api_providers p ON p.id = m.provider_id
       WHERE m.enabled = TRUE AND p.enabled = TRUE
       ORDER BY m.is_default DESC, m.sort_order ASC, m.id ASC`
    );

    return res.rows.map((r) => ({
      id: r.id,
      providerName: r.provider_name,
      name: r.display_name,
      model: r.model_id,
      isDefault: r.is_default,
      maxRepairRounds: r.max_repair_rounds,
    }));
  }

  async resolveEnabledModel(
    modelRowId?: number
  ): Promise<ResolvedModelWithProvider> {
    if (typeof modelRowId === 'number' && Number.isFinite(modelRowId)) {
      const res = await this.db.query<{
        model_row_id: number;
        model_id: string;
        display_name: string;
        provider_id: number;
        provider_name: string;
        base_url: string;
        api_key: string;
        protocol: ApiProtocol;
        temperature: number;
        max_repair_rounds: number;
      }>(
        `SELECT m.id AS model_row_id,
                m.model_id,
                m.display_name,
                p.id AS provider_id,
                p.name AS provider_name,
                p.base_url,
                p.api_key,
                p.protocol,
                p.temperature,
                p.max_repair_rounds
         FROM api_models m
         JOIN api_providers p ON p.id = m.provider_id
         WHERE m.id = $1 AND m.enabled = TRUE AND p.enabled = TRUE
         LIMIT 1`,
        [modelRowId]
      );
      if (res.rows[0]) return this.mapResolved(res.rows[0]);
      throw new BadRequestException('所选模型不可用或已被管理员停用，请重新选择模型');
    }

    const res = await this.db.query<{
      model_row_id: number;
      model_id: string;
      display_name: string;
      provider_id: number;
      provider_name: string;
      base_url: string;
      api_key: string;
      protocol: ApiProtocol;
      temperature: number;
      max_repair_rounds: number;
    }>(
      `SELECT m.id AS model_row_id,
              m.model_id,
              m.display_name,
              p.id AS provider_id,
              p.name AS provider_name,
              p.base_url,
              p.api_key,
              p.protocol,
              p.temperature,
              p.max_repair_rounds
       FROM api_models m
       JOIN api_providers p ON p.id = m.provider_id
       WHERE m.enabled = TRUE AND p.enabled = TRUE
       ORDER BY m.is_default DESC, m.sort_order ASC, m.id ASC
       LIMIT 1`
    );

    if (!res.rows[0]) {
      throw new BadRequestException(
        '管理员尚未配置可用模型，请先由管理员进入「管理后台 → 模型服务商」添加模型'
      );
    }
    return this.mapResolved(res.rows[0]);
  }

  async resolveModelForAdminTest(
    modelRowId: number
  ): Promise<ResolvedModelWithProvider> {
    const res = await this.db.query<{
      model_row_id: number;
      model_id: string;
      display_name: string;
      provider_id: number;
      provider_name: string;
      base_url: string;
      api_key: string;
      protocol: ApiProtocol;
      temperature: number;
      max_repair_rounds: number;
    }>(
      `SELECT m.id AS model_row_id,
              m.model_id,
              m.display_name,
              p.id AS provider_id,
              p.name AS provider_name,
              p.base_url,
              p.api_key,
              p.protocol,
              p.temperature,
              p.max_repair_rounds
       FROM api_models m
       JOIN api_providers p ON p.id = m.provider_id
       WHERE m.id = $1
       LIMIT 1`,
      [modelRowId]
    );
    if (!res.rows[0]) {
      throw new NotFoundException('模型不存在');
    }
    return this.mapResolved(res.rows[0]);
  }

  // --- Admin Providers ---

  async listAdminProviders(): Promise<AdminProviderDto[]> {
    const pRes = await this.db.query<ApiProviderRow>(
      'SELECT * FROM api_providers ORDER BY id ASC'
    );
    const mRes = await this.db.query<ApiModelRow>(
      'SELECT * FROM api_models ORDER BY is_default DESC, sort_order ASC, id ASC'
    );

    const modelsByProvider = new Map<number, AdminModelDto[]>();
    for (const m of mRes.rows) {
      const list = modelsByProvider.get(m.provider_id) ?? [];
      list.push(this.toAdminModelDto(m));
      modelsByProvider.set(m.provider_id, list);
    }

    return pRes.rows.map((p) =>
      this.toAdminProviderDto(p, modelsByProvider.get(p.id) ?? [])
    );
  }

  async getProviderRow(id: number): Promise<ApiProviderRow> {
    const res = await this.db.query<ApiProviderRow>(
      'SELECT * FROM api_providers WHERE id = $1 LIMIT 1',
      [id]
    );
    if (!res.rows[0]) {
      throw new NotFoundException('服务商配置不存在');
    }
    return res.rows[0];
  }

  async createProvider(input: CreateProviderDto): Promise<AdminProviderDto> {
    const name = input.name?.trim();
    const baseUrl = input.baseUrl?.trim().replace(/\/+$/, '');
    const apiKey = input.apiKey?.trim();
    const protocol: ApiProtocol =
      input.protocol === 'openai-responses' ? 'openai-responses' : 'openai-chat';

    if (!name || !baseUrl || !apiKey) {
      throw new BadRequestException('请完整填写显示名称、API 地址和 API 密钥');
    }

    const temperature = this.clampTemperature(input.temperature, 0.2);
    const maxRepairRounds = this.clampRepairRounds(input.maxRepairRounds, 2);
    const enabled = input.enabled !== false;

    const pRes = await this.db.query<ApiProviderRow>(
      `INSERT INTO api_providers (name, base_url, api_key, protocol, temperature, max_repair_rounds, enabled)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [name, baseUrl, apiKey, protocol, temperature, maxRepairRounds, enabled]
    );
    const provider = pRes.rows[0];

    const createdModels: AdminModelDto[] = [];
    if (Array.isArray(input.initialModels) && input.initialModels.length > 0) {
      for (const rawModelId of input.initialModels) {
        const cleanId = rawModelId?.trim();
        if (!cleanId) continue;
        try {
          const m = await this.addModelToProvider(provider.id, {
            modelId: cleanId,
            displayName: cleanId,
          });
          createdModels.push(m);
        } catch {
          // skip duplicate
        }
      }
    }

    return this.toAdminProviderDto(provider, createdModels);
  }

  async updateProvider(
    id: number,
    input: UpdateProviderDto
  ): Promise<AdminProviderDto> {
    const existing = await this.getProviderRow(id);
    const name = input.name !== undefined ? input.name.trim() : existing.name;
    const baseUrl =
      input.baseUrl !== undefined
        ? input.baseUrl.trim().replace(/\/+$/, '')
        : existing.base_url;
    const apiKey = input.apiKey?.trim() ? input.apiKey.trim() : existing.api_key;
    const protocol: ApiProtocol =
      input.protocol === 'openai-responses' || input.protocol === 'openai-chat'
        ? input.protocol
        : existing.protocol;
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

    if (!name || !baseUrl) {
      throw new BadRequestException('显示名称和 API 地址不能为空');
    }

    const res = await this.db.query<ApiProviderRow>(
      `UPDATE api_providers
       SET name = $1,
           base_url = $2,
           api_key = $3,
           protocol = $4,
           temperature = $5,
           max_repair_rounds = $6,
           enabled = $7,
           updated_at = NOW()
       WHERE id = $8
       RETURNING *`,
      [name, baseUrl, apiKey, protocol, temperature, maxRepairRounds, enabled, id]
    );

    const mRes = await this.db.query<ApiModelRow>(
      'SELECT * FROM api_models WHERE provider_id = $1 ORDER BY is_default DESC, sort_order ASC, id ASC',
      [id]
    );

    return this.toAdminProviderDto(
      res.rows[0],
      mRes.rows.map((m) => this.toAdminModelDto(m))
    );
  }

  async deleteProvider(id: number): Promise<void> {
    const res = await this.db.query('DELETE FROM api_providers WHERE id = $1', [
      id,
    ]);
    if (res.rowCount === 0) {
      throw new NotFoundException('服务商配置不存在');
    }
  }

  // --- Admin Models ---

  async addModelToProvider(
    providerId: number,
    input: {
      modelId: string;
      displayName?: string;
      enabled?: boolean;
      isDefault?: boolean;
    }
  ): Promise<AdminModelDto> {
    await this.getProviderRow(providerId);
    const modelId = input.modelId?.trim();
    const displayName = input.displayName?.trim() || modelId;
    if (!modelId) {
      throw new BadRequestException('请输入模型 ID');
    }

    const countRes = await this.db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM api_models'
    );
    const isDefault =
      Boolean(input.isDefault) || Number(countRes.rows[0]?.count || 0) === 0;
    const enabled = input.enabled !== false;

    if (isDefault) {
      await this.db.query('UPDATE api_models SET is_default = FALSE');
    }

    try {
      const res = await this.db.query<ApiModelRow>(
        `INSERT INTO api_models (provider_id, model_id, display_name, enabled, is_default)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [providerId, modelId, displayName, enabled, isDefault]
      );
      return this.toAdminModelDto(res.rows[0]);
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === '23505'
      ) {
        throw new ConflictException(`该服务商下已存在模型 "${modelId}"`);
      }
      throw err;
    }
  }

  async updateModel(
    modelRowId: number,
    patch: {
      modelId?: string;
      displayName?: string;
      enabled?: boolean;
      isDefault?: boolean;
    }
  ): Promise<AdminModelDto> {
    const existingRes = await this.db.query<ApiModelRow>(
      'SELECT * FROM api_models WHERE id = $1 LIMIT 1',
      [modelRowId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('模型不存在');
    }

    const modelId =
      patch.modelId !== undefined ? patch.modelId.trim() : existing.model_id;
    const displayName =
      patch.displayName !== undefined
        ? patch.displayName.trim()
        : existing.display_name;
    const enabled =
      typeof patch.enabled === 'boolean' ? patch.enabled : existing.enabled;
    const isDefault =
      typeof patch.isDefault === 'boolean'
        ? patch.isDefault
        : existing.is_default;

    if (!modelId || !displayName) {
      throw new BadRequestException('模型 ID 和显示名称不能为空');
    }

    if (isDefault) {
      await this.db.query(
        'UPDATE api_models SET is_default = FALSE WHERE id <> $1',
        [modelRowId]
      );
    }

    const res = await this.db.query<ApiModelRow>(
      `UPDATE api_models
       SET model_id = $1, display_name = $2, enabled = $3, is_default = $4
       WHERE id = $5
       RETURNING *`,
      [modelId, displayName, enabled, isDefault, modelRowId]
    );
    return this.toAdminModelDto(res.rows[0]);
  }

  async deleteModel(modelRowId: number): Promise<void> {
    const res = await this.db.query('DELETE FROM api_models WHERE id = $1', [
      modelRowId,
    ]);
    if (res.rowCount === 0) {
      throw new NotFoundException('模型不存在');
    }
  }

  // --- System Prompt & Guardrail Settings ---

  async getPromptSettings(): Promise<PromptSettingsDto> {
    const res = await this.db.query<{ key: string; value: string }>(
      `SELECT key, value FROM system_settings
       WHERE key IN ('guardrail_enabled', 'extra_system_prompt')`
    );
    const map = new Map(res.rows.map((r) => [r.key, r.value]));
    return {
      guardrailEnabled: map.get('guardrail_enabled') !== 'false',
      extraSystemPrompt: map.get('extra_system_prompt') || '',
    };
  }

  async updatePromptSettings(
    patch: Partial<PromptSettingsDto>
  ): Promise<PromptSettingsDto> {
    if (typeof patch.guardrailEnabled === 'boolean') {
      await this.upsertSetting(
        'guardrail_enabled',
        patch.guardrailEnabled ? 'true' : 'false'
      );
    }
    if (typeof patch.extraSystemPrompt === 'string') {
      await this.upsertSetting(
        'extra_system_prompt',
        patch.extraSystemPrompt.slice(0, 6000)
      );
    }
    return this.getPromptSettings();
  }

  private async upsertSetting(key: string, value: string): Promise<void> {
    await this.db.query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [key, value]
    );
  }

  private mapResolved(r: {
    model_row_id: number;
    model_id: string;
    display_name: string;
    provider_id: number;
    provider_name: string;
    base_url: string;
    api_key: string;
    protocol: ApiProtocol;
    temperature: number;
    max_repair_rounds: number;
  }): ResolvedModelWithProvider {
    return {
      modelRowId: r.model_row_id,
      modelId: r.model_id,
      displayName: r.display_name,
      providerId: r.provider_id,
      providerName: r.provider_name,
      baseUrl: r.base_url,
      apiKey: r.api_key,
      protocol:
        r.protocol === 'openai-responses' ? 'openai-responses' : 'openai-chat',
      temperature: r.temperature,
      maxRepairRounds: r.max_repair_rounds,
    };
  }

  private toAdminProviderDto(
    row: ApiProviderRow,
    models: AdminModelDto[]
  ): AdminProviderDto {
    return {
      id: row.id,
      name: row.name,
      baseUrl: row.base_url,
      apiKeyMasked: maskApiKey(row.api_key),
      hasApiKey: Boolean(row.api_key),
      protocol:
        row.protocol === 'openai-responses' ? 'openai-responses' : 'openai-chat',
      temperature: row.temperature,
      maxRepairRounds: row.max_repair_rounds,
      enabled: row.enabled,
      models,
      updatedAt: row.updated_at,
    };
  }

  private toAdminModelDto(row: ApiModelRow): AdminModelDto {
    return {
      id: row.id,
      providerId: row.provider_id,
      modelId: row.model_id,
      displayName: row.display_name,
      enabled: row.enabled,
      isDefault: row.is_default,
      sortOrder: row.sort_order,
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
