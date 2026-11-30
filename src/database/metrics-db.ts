/**
 * ------------------------------------------------------------------
 * Metrics Database
 * ------------------------------------------------------------------
 * File SQLite riêng (`~/.aiweb2api/metrics.sqlite`) chứa các bảng
 * thống kê: `model_stats` và `metrics`. Tách khỏi accounts DB để
 * dữ liệu thống kê không ảnh hưởng tới migration của accounts.
 *
 * Main functions:
 * - initMetricsDatabase()  : Khởi tạo kết nối + chạy schema
 * - getMetricsDataStore()  : Lấy DataStore (Kysely) cho metrics DB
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
import { createSqliteDataStore, type DataStore } from './datastore';
import { openSqlite } from './sqlite';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('MetricsDatabase');

const DB_FILENAME = 'metrics.sqlite';

let metricsDb: Database.Database | null = null;
let metricsDataStore: DataStore | null = null;

// ─── Functions ──────────────────────────────────────────────────────────

/**
 * Khởi tạo kết nối tới `~/.aiweb2api/metrics.sqlite` và chạy schema.
 * Idempotent — gọi nhiều lần cũng chỉ mở 1 kết nối.
 */
export const initMetricsDatabase = (customPath?: string): void => {
  if (metricsDb) return;

  const basePath = ensureAppDataDir();
  const dbPath = customPath || path.join(basePath, DB_FILENAME);

  try {
    metricsDb = openSqlite(dbPath);
    runMetricsMigrations(metricsDb);
    metricsDataStore = createSqliteDataStore(metricsDb);
  } catch (err) {
    logger.error('Could not connect to metrics database', err);
    metricsDb = null;
    metricsDataStore = null;
    throw err;
  }
};

/**
 * Lấy DataStore (Kysely) cho metrics database.
 */
export const getMetricsDataStore = (): DataStore => {
  if (!metricsDataStore) {
    throw new Error('Metrics database not initialized');
  }
  return metricsDataStore;
};

// ─── Migrations ──────────────────────────────────────────────────────────

function runMetricsMigrations(db: Database.Database): void {
  migrateModelStats(db);
  migrateMetrics(db);
}

function migrateModelStats(db: Database.Database): void {
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS model_stats (
        provider_id     TEXT NOT NULL,
        model_id        TEXT NOT NULL,
        success_rate    REAL DEFAULT NULL,
        updated_at      INTEGER NOT NULL,
        PRIMARY KEY (provider_id, model_id)
      )
    `);


  } catch (err) {
    logger.error('Error initializing model_stats table', err);
  }
}

function migrateMetrics(db: Database.Database): void {
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS metrics (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        provider_id TEXT NOT NULL,
        model_id    TEXT NOT NULL,
        account_id  TEXT NOT NULL,
        status      TEXT DEFAULT 'success',
        total_tokens INTEGER DEFAULT 0,
        timestamp   INTEGER NOT NULL
      )
    `);

    const cols = (db.pragma('table_info(metrics)') as any[]).map((c) => c.name);
    if (!cols.includes('status')) {
      db.exec("ALTER TABLE metrics ADD COLUMN status TEXT DEFAULT 'success'");
    }

    db.exec('CREATE INDEX IF NOT EXISTS idx_metrics_timestamp          ON metrics(timestamp)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_metrics_account_time       ON metrics(account_id, timestamp)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_metrics_provider_model_time ON metrics(provider_id, model_id, timestamp)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_metrics_status             ON metrics(status)');
  } catch (err) {
    logger.error('Error initializing metrics table', err);
  }
}
