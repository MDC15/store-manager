import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { DbContext } from '../db';
import { sessions, users } from '../db/schema';
import { AppError } from './errors';
import type { AuthUser } from './types';

export const SESSION_COOKIE_NAME = 'shop_session';

export function getSessionTtlMs(): number {
  const days = Number(process.env.SESSION_TTL_DAYS ?? 7);
  const safeDays = Number.isFinite(days) && days > 0 && days <= 90 ? days : 7;
  return safeDays * 24 * 60 * 60 * 1000;
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function authenticateUser(
  ctx: DbContext,
  username: string,
  password: string
): { user: AuthUser; token: string } {
  const found = ctx.db
    .select()
    .from(users)
    .where(eq(users.username, username.trim()))
    .get();

  if (!found || !bcrypt.compareSync(password, found.passwordHash)) {
    throw new AppError(401, 'Tên đăng nhập hoặc mật khẩu không đúng');
  }

  if (!found.isActive) {
    throw new AppError(403, 'Tài khoản này đã bị vô hiệu hóa');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();

  ctx.db
    .insert(sessions)
    .values({
      tokenHash,
      userId: found.id,
      expiresAt: now + getSessionTtlMs(),
      createdAt: now,
    })
    .run();

  return {
    token: rawToken,
    user: {
      id: found.id,
      name: found.name,
      username: found.username,
      role: found.role,
      isActive: found.isActive,
    },
  };
}

export function getUserFromSessionToken(
  ctx: DbContext,
  rawToken: string | undefined
): AuthUser | null {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();

  const row = ctx.db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      name: users.name,
      username: users.username,
      role: users.role,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .get();

  if (!row || !row.isActive) {
    return null;
  }

  return {
    id: row.userId,
    name: row.name,
    username: row.username,
    role: row.role,
    isActive: row.isActive,
  };
}

export function deleteSessionByToken(ctx: DbContext, rawToken: string | undefined): void {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  ctx.db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)).run();
}

export function deleteSessionsForUser(ctx: DbContext, userId: number): void {
  ctx.db.delete(sessions).where(eq(sessions.userId, userId)).run();
}
