import 'dotenv/config';
import { closeDefaultDatabase, getDbContext } from './index';
import { initializeDatabase } from './setup';

const ctx = getDbContext();
initializeDatabase(ctx);
console.log(`Đã khởi tạo và nạp dữ liệu mẫu tại: ${ctx.dbPath}`);
closeDefaultDatabase();
