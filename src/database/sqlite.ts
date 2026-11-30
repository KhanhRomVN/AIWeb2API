/**
 * ------------------------------------------------------------------
 * SQLite Helper
 * ------------------------------------------------------------------
 * Mở kết nối better-sqlite3 dùng chung cho mọi database của ứng dụng
 * (accounts / metrics / config). Tự tìm native binding khi chạy ở môi
 * trường binary (pkg) hoặc npm package.
 *
 * Main functions:
 * - resolveNativeBinding() : Tìm `better_sqlite3.node` (pkg/npm)
 * - openSqlite()           : Mở DB, bật WAL, trả về connection
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import Database from 'better-sqlite3';
import * as fs from 'fs';
import * as path from 'path';

// ── Config ──
import { envInfo } from '../config/runtime';

// ── Utils ──
import { createLogger } from '../utils/logger';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('SQLite');

const BINDING_FILE = 'better_sqlite3.node';
const BUSY_TIMEOUT_MS = 10000;

// ─── Functions ──────────────────────────────────────────────────────────

/**
 * Tìm đường dẫn native binding `better_sqlite3.node` cho môi trường
 * binary (pkg) hoặc npm global install. Trả về `undefined` nếu không tìm thấy
 * để better-sqlite3 tự dùng cơ chế search mặc định.
 */
export const resolveNativeBinding = (): string | undefined => {
  const buildRelease = ['build', 'Release', BINDING_FILE];

  const candidates = [
    // 0. Cạnh file thực thi (standalone binary)
    path.join(path.dirname(process.execPath), BINDING_FILE),
    // 1. Build path cục bộ (pkg binary có bundle sẵn)
    path.join(__dirname, ...buildRelease),
    // 2. node_modules chuẩn (tương đối với baseDir của npm package)
    path.join(envInfo.baseDir, 'node_modules', 'better-sqlite3', ...buildRelease),
    // 3. Fallback (một số bản global install)
    path.join(path.dirname(envInfo.baseDir), 'better-sqlite3', ...buildRelease),
  ];

  const found = candidates.find((p) => fs.existsSync(p));
  if (found) return found;

  logger.warn(
    'Could not find better-sqlite3 native binding in known locations. Falling back to default search.',
  );
  return undefined;
};

/**
 * Mở một SQLite database và bật WAL.
 * Ở môi trường bundle/binary sẽ chỉ định rõ native binding.
 */
export const openSqlite = (dbPath: string): Database.Database => {
  const isCjsBundle =
    envInfo.isBinary || envInfo.isNpmPackage || __filename.endsWith('start.js');

  const opts: Database.Options = { timeout: BUSY_TIMEOUT_MS };
  if (isCjsBundle) {
    const nativeBinding = resolveNativeBinding();
    if (nativeBinding) opts.nativeBinding = nativeBinding;
  }

  const db = new Database(dbPath, opts);
  db.pragma('journal_mode = WAL'); // WAL: đọc/ghi đồng thời tốt hơn
  return db;
};
