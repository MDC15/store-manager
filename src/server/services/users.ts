import bcrypt from 'bcryptjs';
import { asc, eq } from 'drizzle-orm';
import type { DbContext } from '../../db';
import { users } from '../../db/schema';
import { deleteSessionsForUser } from '../auth';
import { AppError, isUniqueConstraintError } from '../errors';
import type { AuthUser, UserDto } from '../types';

function mapUser(row: typeof users.$inferSelect): UserDto {
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    role: row.role,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listUsers(ctx: DbContext): UserDto[] {
  const rows = ctx.db.select().from(users).orderBy(asc(users.id)).all();
  return rows.map(mapUser);
}

export function createUser(
  ctx: DbContext,
  input: { name: string; username: string; password: string; role: 'admin' | 'staff' },
  actor: AuthUser
): UserDto {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Chỉ tài khoản quản trị mới được tạo tài khoản mới');
  }
  const now = Date.now();
  const passwordHash = bcrypt.hashSync(input.password, 10);
  try {
    const created = ctx.db
      .insert(users)
      .values({
        name: input.name.trim(),
        username: input.username.trim(),
        passwordHash,
        role: input.role,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
    return mapUser(created);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(409, `Tên đăng nhập "${input.username}" đã tồn tại`);
    }
    throw err;
  }
}

export function toggleUserActive(
  ctx: DbContext,
  targetUserId: number,
  isActive: boolean,
  actor: AuthUser
): UserDto {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Chỉ tài khoản quản trị mới được thay đổi trạng thái tài khoản');
  }
  if (actor.id === targetUserId && !isActive) {
    throw new AppError(400, 'Không thể tự vô hiệu hóa tài khoản đang đăng nhập');
  }

  const target = ctx.db.select().from(users).where(eq(users.id, targetUserId)).get();
  if (!target) {
    throw new AppError(404, 'Không tìm thấy tài khoản');
  }

  const updated = ctx.db
    .update(users)
    .set({ isActive, updatedAt: Date.now() })
    .where(eq(users.id, targetUserId))
    .returning()
    .get();

  if (!isActive) {
    deleteSessionsForUser(ctx, targetUserId);
  }
  return mapUser(updated);
}

export function resetUserPassword(
  ctx: DbContext,
  targetUserId: number,
  newPassword: string,
  actor: AuthUser
): UserDto {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Chỉ tài khoản quản trị mới được đặt lại mật khẩu');
  }
  const target = ctx.db.select().from(users).where(eq(users.id, targetUserId)).get();
  if (!target) {
    throw new AppError(404, 'Không tìm thấy tài khoản');
  }
  const passwordHash = bcrypt.hashSync(newPassword, 10);
  const updated = ctx.db
    .update(users)
    .set({ passwordHash, updatedAt: Date.now() })
    .where(eq(users.id, targetUserId))
    .returning()
    .get();

  if (actor.id !== targetUserId) {
    deleteSessionsForUser(ctx, targetUserId);
  }
  return mapUser(updated);
}
