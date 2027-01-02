import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import * as schema from './schema';

export type AppDatabase = BetterSQLite3Database<typeof schema>;

export interface DbContext {
  sqlite: Database.Database;
  db: AppDatabase;
  dbPath: string;
}

export function resolveDbPath(customPath?: string): string {
  const target = customPath ?? process.env.DATABASE_PATH ?? './data/app.db';
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), target);
}

export function openDatabase(customPath?: string): DbContext {
  const dbPath = resolveDbPath(customPath);
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');

  const db = drizzle(sqlite, { schema });
  return { sqlite, db, dbPath };
}

let cachedContext: DbContext | null = null;

export function getDbContext(): DbContext {
  if (!cachedContext) {
    cachedContext = openDatabase();
  }
  return cachedContext;
}

export function closeDefaultDatabase(): void {
  if (cachedContext) {
    cachedContext.sqlite.close();
    cachedContext = null;
  }
}
