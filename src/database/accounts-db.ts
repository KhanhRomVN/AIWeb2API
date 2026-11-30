/**
 * ------------------------------------------------------------------
 * Accounts Database
 * ------------------------------------------------------------------
 * Kết nối SQLite chính (`~/.aiweb2api/aiweb2api-accounts.sqlite`) chứa
 * bảng `accounts`. Chạy migrations khi khởi tạo.
 *
 * Main functions:
 * - initDatabase()  : Khởi tạo DB chính + chạy migrations
 * - getDb()         : Lấy connection better-sqlite3 (sync)
 * - getDataStore()  : Lấy DataStore (Kysely)
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import type Database from 'better-sqlite3';
import * as path from 'path';

// ── Config ──
import { ensureAppDataDir } from '../config/paths';

// ── Utils ──
import { createLogger } from '../utils/logger';

// ── Database ──
import { runMigrations } from './accounts-migrations';
import { createSqliteDataStore, type DataStore } from './datastore';
import { openSqlite } from './sqlite';

// ─── Constants ─────────────────────────────────────────────────────────
const logger = createLogger('Database');

const DB_FILENAME = 'aiweb2api-accounts.sqlite';

// ─── Database Instance ────────────────────────────────────────────────
let db: Database.Database | null = null;
let dataStore: DataStore | null = null;

// ─── Functions ──────────────────────────────────────────────────────────

export const initDatabase = (customPath?: string): void => {
  const basePath = ensureAppDataDir();
  const dbPath = customPath || path.join(basePath, DB_FILENAME);

  try {
    db = openSqlite(dbPath);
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
