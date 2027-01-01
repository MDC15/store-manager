import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { Request, Response, NextFunction } from 'express';
import type { DbContext } from '../db';
import { sessions, users } from '../db/schema';
import { AppError } from './errors';
import type { AuthUser } from './types';

export const SESSION_COOKIE_NAME = 'shop_session';

function getSessionTtlMs(): number {
  const days = Number(process.env.SESSION_TTL_DAYS ?? 7);
  const safeDays = Number.isFinite(days) && days > 0 && days <= 90 ? days : 7;
  return safeDays * 24 * 60 * 60 * 1000;
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(getSessionTtlMs() / 1000);
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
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

export function getUserFromSessionToken(ctx: DbContext, rawToken: string | undefined): AuthUser | null {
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

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function verifyCsrfOrigin(req: Request, _res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  const origin = req.headers.origin;
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'XMLHttpRequest') {
    return next();
  }
  if (!origin) {
    return next();
  }
  try {
    const originUrl = new URL(origin);
    const forwardedHost = req.headers['x-forwarded-host'];
    const hostHeader =
      typeof forwardedHost === 'string'
        ? forwardedHost.split(',')[0].trim()
        : req.headers.host;
    if (hostHeader && originUrl.host === hostHeader) {
      return next();
    }
  } catch {
    // fall through
  }
  next(new AppError(403, 'Yêu cầu không hợp lệ (kiểm tra nguồn gốc thất bại)'));
}

export function createAuthMiddleware(getCtx: () => DbContext) {
  function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    const user = getUserFromSessionToken(getCtx(), token);
    if (!user) {
      return next(new AppError(401, 'Vui lòng đăng nhập để tiếp tục'));
    }
    req.user = user;
    next();
  }

  function requireAdmin(req: AuthedRequest, _res: Response, next: NextFunction): void {
    if (!req.user) {
      return next(new AppError(401, 'Vui lòng đăng nhập để tiếp tục'));
    }
    if (req.user.role !== 'admin') {
      return next(new AppError(403, 'Chỉ tài khoản quản trị mới có quyền thực hiện thao tác này'));
    }
    next();
  }

  return { requireAuth, requireAdmin };
}
