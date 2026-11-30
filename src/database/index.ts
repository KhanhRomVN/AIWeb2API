/**
 * ------------------------------------------------------------------
 * Database Entry
 * ------------------------------------------------------------------
 * Public API của tầng database. 3 file SQLite độc lập:
 * - accounts : tài khoản provider      (accounts-db.ts)
 * - metrics  : thống kê usage          (metrics-db.ts)
 * - config   : cấu hình toàn cục       (config-db.ts)
 *
 * Main functions:
 * - initAllDatabases() : Khởi tạo cả 3 database (gọi 1 lần khi startup)
 * ------------------------------------------------------------------
 */

import { initDatabase } from './accounts-db';
import { initMetricsDatabase } from './metrics-db';
import { initConfigDatabase } from './config-db';

export { initDatabase, getDb, getDataStore } from './accounts-db';
export { initMetricsDatabase, getMetricsDataStore } from './metrics-db';
export { initConfigDatabase, getConfigDb } from './config-db';
export type { DataStore } from './datastore';
export type {
  AccountsDatabase,
  MetricsDatabase,
  Database as DbSchema,
} from './schema';

/** Khởi tạo toàn bộ database. `accountsDbPath` chỉ áp dụng cho DB accounts. */
export const initAllDatabases = (accountsDbPath?: string): void => {
  initDatabase(accountsDbPath);
  initMetricsDatabase();
  initConfigDatabase();
};
