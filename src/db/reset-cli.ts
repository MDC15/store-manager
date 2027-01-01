import 'dotenv/config';
import fs from 'node:fs';
import { closeDefaultDatabase, getDbContext, resolveDbPath } from './index';
import { initializeDatabase } from './setup';

const dbPath = resolveDbPath();
closeDefaultDatabase();

for (const suffix of ['', '-wal', '-shm', '-journal']) {
  const filePath = `${dbPath}${suffix}`;
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

const ctx = getDbContext();
initializeDatabase(ctx);
console.log(`Đã xóa dữ liệu cũ và khởi tạo lại cơ sở dữ liệu tại: ${ctx.dbPath}`);
closeDefaultDatabase();
