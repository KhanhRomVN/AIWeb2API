/**
 * ------------------------------------------------------------------
 * Paths
 * ------------------------------------------------------------------
 * Nơi DUY NHẤT định nghĩa các đường dẫn hệ thống của ứng dụng, để các
 * module không tự ghép `__dirname + '../..'` hay `~/.aiweb2api` rải rác.
 *
 * Main exports:
 * - PACKAGE_ROOT      : Thư mục chứa package.json (cha của `src/`)
 * - ENV_FILE          : File `.env` gốc của workspace
 * - EXTENSIONS_DIR    : Thư mục `extensions/` (browser extension bridge)
 * - getAppDataDir()   : `~/.aiweb2api` (dữ liệu người dùng)
 * - ensureAppDataDir(): Như trên nhưng đảm bảo thư mục đã tồn tại
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// ─── Constants ──────────────────────────────────────────────────────────

/** Tên thư mục dữ liệu người dùng trong `$HOME`. */
export const APP_DATA_DIRNAME = '.aiweb2api';

/** `true` khi chạy trực tiếp từ source TypeScript (ts-node/tsx), `false` khi đã bundle. */
const IS_SOURCE = __filename.endsWith('.ts');

/**
 * Thư mục chứa `package.json` và `extensions/`.
 * - Source : `src/config/` → `../..` = cha của `src/`
 * - Bundle : giữ nguyên cách tính cũ (tương đối từ thư mục chứa bundle)
 */
export const PACKAGE_ROOT = path.resolve(__dirname, '../..');

/** `.env` nằm ở workspace root: source cao hơn package 1 cấp, bundle cùng cấp. */
export const ENV_FILE = IS_SOURCE
  ? path.resolve(PACKAGE_ROOT, '..', '.env')
  : path.resolve(PACKAGE_ROOT, '.env');

export const EXTENSIONS_DIR = path.join(PACKAGE_ROOT, 'extensions');

// ─── Functions ──────────────────────────────────────────────────────────

/** Thư mục dữ liệu người dùng `~/.aiweb2api` (không tạo thư mục). */
export const getAppDataDir = (): string =>
  path.join(os.homedir(), APP_DATA_DIRNAME);

/** Như `getAppDataDir()` nhưng tạo thư mục nếu chưa có. */
export const ensureAppDataDir = (): string => {
  const dir = getAppDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
};
