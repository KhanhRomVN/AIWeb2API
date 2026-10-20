/**
 * ------------------------------------------------------------------
 * Database Connection
 * ------------------------------------------------------------------
 * Quản lý kết nối SQLite cho toàn bộ ứng dụng. Hỗ trợ tìm native binding
 * cho better-sqlite3 trong môi trường binary (pkg) và npm package.
 *
 * Main functions:
 * - initDatabase()          : Khởi tạo DB chính (`aiweb2api-accounts.sqlite`), chạy migrations
 * - getDb()                 : Lấy DB instance
 * - getDataStore()          : Lấy DataStore (Kysely)
 * - resolveNativeBinding()  : Tìm native binding cho better-sqlite3 (pkg/npm)
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import Database from 'better-sqlite3';
import path from 'path';
import os from 'os';
import fs from 'fs';

// ── Utils ──
import { createLogger } from '../utils/logger';
import { envInfo } from '../utils/env-info';

// ── Database ──
import { runMigrations } from './migrations';
import { createSqliteDataStore, type DataStore } from './datastore';

// ─── Constants ─────────────────────────────────────────────────────────
const logger = createLogger('Database');

// ─── Database Instance ────────────────────────────────────────────────
let db: Database.Database | null = null;
let dataStore: DataStore | null = null;

// ─── Functions ──────────────────────────────────────────────────────────

/**
 * Tìm đường dẫn native binding `better_sqlite3.node` cho môi trường
 * binary (pkg) hoặc npm global install. Trả về `undefined` nếu không tìm thấy
 * để better-sqlite3 tự dùng cơ chế search mặc định.
 */
export const resolveNativeBinding = (): string | undefined => {
  // 0. Alongside executable (useful for standalone binaries)
  const exeDirBindingPath = path.join(
    path.dirname(process.execPath),
    'better_sqlite3.node',
  );

  // 1. Local build path (e.g. for pkg binary where we bundle it)
  const distBindingPath = path.join(
    __dirname,
    'build',
    'Release',
    'better_sqlite3.node',
  );

  // 2. Standard node_modules path (relative to baseDir for npm package)
  const npmBindingPath = path.join(
    envInfo.baseDir,
    'node_modules',
    'better-sqlite3',
    'build',
    'Release',
    'better_sqlite3.node',
  );

  // 3. Fallback path (as seen in some global installs)
  const globalBindingPath = path.join(
    path.dirname(envInfo.baseDir),
    'better-sqlite3',
    'build',
    'Release',
    'better_sqlite3.node',
  );

  if (fs.existsSync(exeDirBindingPath)) return exeDirBindingPath;
  if (fs.existsSync(distBindingPath)) return distBindingPath;
  if (fs.existsSync(npmBindingPath)) return npmBindingPath;
  if (fs.existsSync(globalBindingPath)) return globalBindingPath;

  logger.warn(
    'Could not find better-sqlite3 native binding in known locations. Falling back to default search.',
  );
  return undefined;
};

export const initDatabase = (customPath?: string): void => {
  const isCjsBundle =
    envInfo.isBinary || envInfo.isNpmPackage || __filename.endsWith('start.js');
  const basePath = path.join(os.homedir(), '.aiweb2api');

  if (!fs.existsSync(basePath)) {
    fs.mkdirSync(basePath, { recursive: true });
  }

  const dbPath = customPath || path.join(basePath, 'aiweb2api-accounts.sqlite');

  try {
    if (isCjsBundle) {
      const nativeBinding = resolveNativeBinding();
      const opts: Database.Options = { timeout: 10000 };
      if (nativeBinding) opts.nativeBinding = nativeBinding;
      db = new Database(dbPath, opts);
    } else {
      db = new Database(dbPath, { timeout: 10000 });
    }

    db.pragma('journal_mode = WAL'); // Enable WAL mode for better concurrency
    runMigrations(db);
    dataStore = createSqliteDataStore(db);
  } catch (err) {
    logger.error('Could not connect to database', err);
    throw err;
  }
};

export const getDb = (): Database.Database => {
  if (!db) {
    throw new Error('Database not initialized');
  }
  return db;
};

export const getDataStore = (): DataStore => {
  if (!dataStore) {
    throw new Error('Database not initialized');
  }
  return dataStore;
};