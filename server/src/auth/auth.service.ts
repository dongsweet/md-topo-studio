import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { getServerEnv } from '../config/env';
import { DatabaseService } from '../db/database.service';
import type {
  AuthUser,
  JwtPayload,
  PublicUserDto,
  UserRole,
  UserRow,
} from './auth.types';

@Injectable()
export class AuthService {
  constructor(private readonly db: DatabaseService) {}

  async login(
    username: string,
    password: string
  ): Promise<{ token: string; user: AuthUser }> {
    const cleanName = username?.trim();
    if (!cleanName || !password) {
      throw new BadRequestException('请输入用户名和密码');
    }

    const res = await this.db.query<UserRow>(
      'SELECT * FROM users WHERE username = $1 LIMIT 1',
      [cleanName]
    );
    const row = res.rows[0];
    if (!row) {
      throw new UnauthorizedException('用户名或密码错误');
    }
    if (!row.enabled) {
      throw new UnauthorizedException('该账号已被管理员禁用');
    }

    const ok = await bcrypt.compare(password, row.password_hash);
    if (!ok) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    const user: AuthUser = {
      id: row.id,
      username: row.username,
      role: row.role,
    };
    const token = this.signToken(user);
    return { token, user };
  }

  signToken(user: AuthUser): string {
    const env = getServerEnv();
    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      role: user.role,
    };
    return jwt.sign(payload, env.jwtSecret, {
      expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    });
  }

  async verifyToken(token: string): Promise<AuthUser> {
    const env = getServerEnv();
    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, env.jwtSecret) as unknown as JwtPayload;
    } catch {
      throw new UnauthorizedException('登录已过期或无效，请重新登录');
    }

    const res = await this.db.query<UserRow>(
      'SELECT id, username, role, enabled FROM users WHERE id = $1 LIMIT 1',
      [decoded.sub]
    );
    const row = res.rows[0];
    if (!row || !row.enabled) {
      throw new UnauthorizedException('账号不存在或已被禁用');
    }

    return {
      id: row.id,
      username: row.username,
      role: row.role,
    };
  }

  async changePassword(
    userId: number,
    oldPassword: string,
    newPassword: string
  ): Promise<void> {
    if (!oldPassword || !newPassword || newPassword.length < 6) {
      throw new BadRequestException('新密码长度不能少于 6 位');
    }

    const res = await this.db.query<UserRow>(
      'SELECT * FROM users WHERE id = $1 LIMIT 1',
      [userId]
    );
    const row = res.rows[0];
    if (!row) {
      throw new NotFoundException('用户不存在');
    }

    const ok = await bcrypt.compare(oldPassword, row.password_hash);
    if (!ok) {
      throw new BadRequestException('原密码不正确');
    }

    const hash = await bcrypt.hash(newPassword, 10);
    await this.db.query(
      'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
      [hash, userId]
    );
  }

  // --- Admin user management ---

  async listUsers(): Promise<PublicUserDto[]> {
    const res = await this.db.query<UserRow>(
      'SELECT id, username, role, enabled, created_at FROM users ORDER BY id ASC'
    );
    return res.rows.map((r) => ({
      id: r.id,
      username: r.username,
      role: r.role,
      enabled: r.enabled,
      createdAt: r.created_at,
    }));
  }

  async createUser(params: {
    username: string;
    password: string;
    role?: UserRole;
  }): Promise<PublicUserDto> {
    const username = params.username?.trim();
    if (!username || username.length < 2) {
      throw new BadRequestException('用户名至少需要 2 个字符');
    }
    if (!params.password || params.password.length < 6) {
      throw new BadRequestException('初始密码至少需要 6 位');
    }
    const role: UserRole = params.role === 'admin' ? 'admin' : 'user';
    const hash = await bcrypt.hash(params.password, 10);

    try {
      const res = await this.db.query<UserRow>(
        `INSERT INTO users (username, password_hash, role, enabled)
         VALUES ($1, $2, $3, TRUE)
         RETURNING id, username, role, enabled, created_at`,
        [username, hash, role]
      );
      const r = res.rows[0];
      return {
        id: r.id,
        username: r.username,
        role: r.role,
        enabled: r.enabled,
        createdAt: r.created_at,
      };
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === '23505'
      ) {
        throw new ConflictException(`用户名 "${username}" 已存在`);
      }
      throw err;
    }
  }

  async updateUser(
    targetId: number,
    operatorId: number,
    patch: { role?: UserRole; enabled?: boolean; password?: string }
  ): Promise<PublicUserDto> {
    if (targetId === operatorId && patch.enabled === false) {
      throw new BadRequestException('不能禁用当前登录的管理员自己');
    }
    if (targetId === operatorId && patch.role && patch.role !== 'admin') {
      throw new BadRequestException('不能取消当前登录管理员自身的管理员权限');
    }

    const existing = await this.db.query<UserRow>(
      'SELECT * FROM users WHERE id = $1 LIMIT 1',
      [targetId]
    );
    if (!existing.rows[0]) {
      throw new NotFoundException('用户不存在');
    }

    const nextRole =
      patch.role === 'admin' || patch.role === 'user'
        ? patch.role
        : existing.rows[0].role;
    const nextEnabled =
      typeof patch.enabled === 'boolean'
        ? patch.enabled
        : existing.rows[0].enabled;
    let nextHash = existing.rows[0].password_hash;

    if (patch.password) {
      if (patch.password.length < 6) {
        throw new BadRequestException('重置密码长度不能少于 6 位');
      }
      nextHash = await bcrypt.hash(patch.password, 10);
    }

    const res = await this.db.query<UserRow>(
      `UPDATE users
       SET role = $1, enabled = $2, password_hash = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING id, username, role, enabled, created_at`,
      [nextRole, nextEnabled, nextHash, targetId]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      username: r.username,
      role: r.role,
      enabled: r.enabled,
      createdAt: r.created_at,
    };
  }

  async deleteUser(targetId: number, operatorId: number): Promise<void> {
    if (targetId === operatorId) {
      throw new BadRequestException('不能删除当前登录的管理员账号');
    }
    const res = await this.db.query('DELETE FROM users WHERE id = $1', [
      targetId,
    ]);
    if (res.rowCount === 0) {
      throw new NotFoundException('用户不存在');
    }
  }
}
