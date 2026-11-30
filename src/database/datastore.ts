/**
 * ------------------------------------------------------------------
 * DataStore
 * ------------------------------------------------------------------
 * Bọc Kysely instance quanh một better-sqlite3 connection có sẵn để
 * repository viết query bằng API async thống nhất (Kysely).
 *
 * Lưu ý: Kysely dùng chính connection truyền vào — không mở thêm file
 * handle, và connection do module `*-db.ts` tương ứng quản lý vòng đời.
 *
 * Main functions:
 * - createSqliteDataStore() : DataStore từ better-sqlite3 connection
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import { Kysely, SqliteDialect } from 'kysely';
import type Database from 'better-sqlite3';

// ── Schema ──
import type { Database as DbSchema } from './schema';

// ─── Types ──────────────────────────────────────────────────────────────

export interface DataStore {
  /** Kysely instance dùng để build query. */
  readonly kysely: Kysely<DbSchema>;
}

// ─── Factories ──────────────────────────────────────────────────────────

export const createSqliteDataStore = (conn: Database.Database): DataStore => ({
  kysely: new Kysely<DbSchema>({
    dialect: new SqliteDialect({ database: conn }),
  }),
});
