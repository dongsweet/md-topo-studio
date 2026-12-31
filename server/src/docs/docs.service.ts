import { Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'node:crypto';
import type {
  DocMode,
  ImageAttachmentDto,
  ValidationIssue,
} from '../ai/ai.dto';
import { DatabaseService } from '../db/database.service';
import { BUILTIN_PRESETS } from './presets';

export interface DocRow {
  id: string;
  user_id: number;
  name: string;
  mode: DocMode;
  content: string;
  builtin_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudioDocDto {
  id: string;
  name: string;
  mode: DocMode;
  content: string;
  updatedAt: number;
  builtinId?: string;
  messageCount?: number;
}

export interface ChatMessageRow {
  id: number;
  doc_id: string;
  user_id: number;
  role: 'user' | 'assistant';
  content: string;
  images_json: Array<{ id?: string; name?: string; dataUrl: string }> | null;
  generated_code: string | null;
  previous_code: string | null;
  mode: DocMode | null;
  refused: boolean;
  repaired: boolean;
  repair_rounds: number;
  valid: boolean | null;
  validation_issues_json: ValidationIssue[] | null;
  model: string | null;
  created_at: string;
}

export interface ChatTurnDto {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: Array<{ id: string; name: string; dataUrl: string }>;
  generatedCode?: string;
  previousCode?: string;
  mode?: DocMode;
  refused?: boolean;
  repaired?: boolean;
  repairRounds?: number;
  valid?: boolean;
  validationIssues?: ValidationIssue[];
  model?: string;
  timestamp: number;
}

@Injectable()
export class DocsService {
  constructor(private readonly db: DatabaseService) {}

  private makeDocId(): string {
    return `doc_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  }

  async listUserDocs(userId: number): Promise<StudioDocDto[]> {
    const res = await this.db.query<DocRow & { message_count: string }>(
      `SELECT d.*,
              (SELECT COUNT(*)::text FROM chat_messages m WHERE m.doc_id = d.id) AS message_count
       FROM user_documents d
       WHERE d.user_id = $1
       ORDER BY d.updated_at DESC, d.created_at DESC`,
      [userId]
    );

    if (res.rows.length === 0) {
      return this.seedBuiltinsForUser(userId);
    }

    return res.rows.map((r) => ({
      ...this.toDocDto(r),
      messageCount: Number(r.message_count || 0),
    }));
  }

  async seedBuiltinsForUser(userId: number): Promise<StudioDocDto[]> {
    const created: StudioDocDto[] = [];
    const now = Date.now();
    for (let i = 0; i < BUILTIN_PRESETS.length; i++) {
      const p = BUILTIN_PRESETS[i];
      const id = this.makeDocId();
      const ts = new Date(now - i * 1000);
      const res = await this.db.query<DocRow>(
        `INSERT INTO user_documents (id, user_id, name, mode, content, builtin_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
         RETURNING *`,
        [id, userId, p.name, p.mode, p.content, p.id, ts]
      );
      created.push(this.toDocDto(res.rows[0]));
    }
    return created;
  }

  async restoreBuiltins(
    userId: number
  ): Promise<{ docs: StudioDocDto[]; addedCount: number }> {
    const existingRes = await this.db.query<{ builtin_id: string | null }>(
      'SELECT builtin_id FROM user_documents WHERE user_id = $1 AND builtin_id IS NOT NULL',
      [userId]
    );
    const existingSet = new Set(
      existingRes.rows.map((r) => r.builtin_id).filter(Boolean)
    );

    let addedCount = 0;
    for (const p of BUILTIN_PRESETS) {
      if (existingSet.has(p.id)) continue;
      await this.db.query(
        `INSERT INTO user_documents (id, user_id, name, mode, content, builtin_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [this.makeDocId(), userId, p.name, p.mode, p.content, p.id]
      );
      addedCount += 1;
    }

    const docs = await this.listUserDocs(userId);
    return { docs, addedCount };
  }

  async getUserDocOrThrow(userId: number, docId: string): Promise<DocRow> {
    const res = await this.db.query<DocRow>(
      'SELECT * FROM user_documents WHERE id = $1 AND user_id = $2 LIMIT 1',
      [docId, userId]
    );
    if (!res.rows[0]) {
      throw new NotFoundException('文档不存在或无权访问');
    }
    return res.rows[0];
  }

  async createDoc(
    userId: number,
    input: { name?: string; mode?: DocMode; content?: string }
  ): Promise<StudioDocDto> {
    const mode: DocMode = input.mode === 'markdown' ? 'markdown' : 'dsl';
    const countRes = await this.db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM user_documents WHERE user_id = $1',
      [userId]
    );
    const nextNum = Number(countRes.rows[0]?.count || 0) + 1;
    const name =
      input.name?.trim() ||
      (mode === 'markdown'
        ? `未命名技术文档 ${nextNum}`
        : `未命名拓扑图 ${nextNum}`);
    const content =
      input.content !== undefined
        ? input.content
        : mode === 'markdown'
          ? `# 新建技术文档\n\n\`\`\`mdtopo\na: 入口服务 (blue)\nb: 核心服务 (green)\n\nrow: a, b\na -> b : 请求\n\`\`\`\n`
          : `title: 新建拓扑图\n\na: 客户端 (blue)\nb: 服务端 (green)\n\nrow: a, b\na -> b : HTTP\n`;

    const res = await this.db.query<DocRow>(
      `INSERT INTO user_documents (id, user_id, name, mode, content)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [this.makeDocId(), userId, name, mode, content]
    );
    return this.toDocDto(res.rows[0]);
  }

  async updateDoc(
    userId: number,
    docId: string,
    patch: { name?: string; mode?: DocMode; content?: string }
  ): Promise<StudioDocDto> {
    const existing = await this.getUserDocOrThrow(userId, docId);
    const name =
      patch.name !== undefined && patch.name.trim()
        ? patch.name.trim()
        : existing.name;
    const mode: DocMode =
      patch.mode === 'markdown' || patch.mode === 'dsl'
        ? patch.mode
        : existing.mode;
    const content =
      patch.content !== undefined ? patch.content : existing.content;

    const res = await this.db.query<DocRow>(
      `UPDATE user_documents
       SET name = $1, mode = $2, content = $3, updated_at = NOW()
       WHERE id = $4 AND user_id = $5
       RETURNING *`,
      [name, mode, content, docId, userId]
    );
    return this.toDocDto(res.rows[0]);
  }

  async duplicateDoc(userId: number, docId: string): Promise<StudioDocDto> {
    const source = await this.getUserDocOrThrow(userId, docId);
    const res = await this.db.query<DocRow>(
      `INSERT INTO user_documents (id, user_id, name, mode, content)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        this.makeDocId(),
        userId,
        `${source.name} 副本`,
        source.mode,
        source.content,
      ]
    );
    return this.toDocDto(res.rows[0]);
  }

  async deleteDoc(userId: number, docId: string): Promise<void> {
    const res = await this.db.query(
      'DELETE FROM user_documents WHERE id = $1 AND user_id = $2',
      [docId, userId]
    );
    if (res.rowCount === 0) {
      throw new NotFoundException('文档不存在或无权访问');
    }
  }

  // --- Chat Messages ---

  async listDocMessages(userId: number, docId: string): Promise<ChatTurnDto[]> {
    await this.getUserDocOrThrow(userId, docId);
    const res = await this.db.query<ChatMessageRow>(
      `SELECT * FROM chat_messages
       WHERE doc_id = $1 AND user_id = $2
       ORDER BY id ASC`,
      [docId, userId]
    );
    return res.rows.map((r) => this.toChatTurnDto(r));
  }

  async appendUserMessage(
    userId: number,
    docId: string,
    content: string,
    images?: ImageAttachmentDto[]
  ): Promise<ChatTurnDto> {
    await this.getUserDocOrThrow(userId, docId);
    const safeImages =
      images && images.length > 0
        ? images.slice(0, 4).map((img, idx) => ({
            id: `img_${Date.now().toString(36)}_${idx}`,
            name: img.name || 'image.png',
            dataUrl: img.dataUrl,
          }))
        : null;

    const res = await this.db.query<ChatMessageRow>(
      `INSERT INTO chat_messages (doc_id, user_id, role, content, images_json)
       VALUES ($1, $2, 'user', $3, $4)
       RETURNING *`,
      [docId, userId, content, safeImages ? JSON.stringify(safeImages) : null]
    );
    return this.toChatTurnDto(res.rows[0]);
  }

  async appendAssistantMessage(
    userId: number,
    docId: string,
    payload: {
      content: string;
      generatedCode?: string;
      previousCode?: string;
      mode?: DocMode;
      refused?: boolean;
      repaired?: boolean;
      repairRounds?: number;
      valid?: boolean;
      validationIssues?: ValidationIssue[];
      model?: string;
    }
  ): Promise<ChatTurnDto> {
    await this.getUserDocOrThrow(userId, docId);
    const res = await this.db.query<ChatMessageRow>(
      `INSERT INTO chat_messages (
         doc_id, user_id, role, content,
         generated_code, previous_code, mode,
         refused, repaired, repair_rounds, valid,
         validation_issues_json, model
       )
       VALUES ($1, $2, 'assistant', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        docId,
        userId,
        payload.content,
        payload.generatedCode ?? null,
        payload.previousCode ?? null,
        payload.mode ?? null,
        Boolean(payload.refused),
        Boolean(payload.repaired),
        payload.repairRounds ?? 0,
        payload.valid ?? null,
        payload.validationIssues && payload.validationIssues.length > 0
          ? JSON.stringify(payload.validationIssues)
          : null,
        payload.model ?? null,
      ]
    );
    return this.toChatTurnDto(res.rows[0]);
  }

  async clearDocMessages(userId: number, docId: string): Promise<void> {
    await this.getUserDocOrThrow(userId, docId);
    await this.db.query(
      'DELETE FROM chat_messages WHERE doc_id = $1 AND user_id = $2',
      [docId, userId]
    );
  }

  private toDocDto(row: DocRow): StudioDocDto {
    return {
      id: row.id,
      name: row.name,
      mode: row.mode === 'markdown' ? 'markdown' : 'dsl',
      content: row.content,
      updatedAt: new Date(row.updated_at).getTime(),
      builtinId: row.builtin_id || undefined,
    };
  }

  private toChatTurnDto(row: ChatMessageRow): ChatTurnDto {
    const images = Array.isArray(row.images_json)
      ? row.images_json.map((img, idx) => ({
          id: img.id || `img_${row.id}_${idx}`,
          name: img.name || 'image.png',
          dataUrl: img.dataUrl,
        }))
      : undefined;

    return {
      id: `msg_${row.id}`,
      role: row.role,
      content: row.content,
      images,
      generatedCode: row.generated_code ?? undefined,
      previousCode: row.previous_code ?? undefined,
      mode: row.mode ?? undefined,
      refused: row.refused || undefined,
      repaired: row.repaired || undefined,
      repairRounds: row.repair_rounds || undefined,
      valid: row.valid ?? undefined,
      validationIssues: row.validation_issues_json ?? undefined,
      model: row.model ?? undefined,
      timestamp: new Date(row.created_at).getTime(),
    };
  }
}
