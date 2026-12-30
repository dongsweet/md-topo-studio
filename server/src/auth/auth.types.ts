export type UserRole = 'admin' | 'user';

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
}

export interface JwtPayload {
  sub: number;
  username: string;
  role: UserRole;
}

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  role: UserRole;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface PublicUserDto {
  id: number;
  username: string;
  role: UserRole;
  enabled: boolean;
  createdAt: string;
}
