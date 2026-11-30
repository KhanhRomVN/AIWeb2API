/**
 * ------------------------------------------------------------------
 * Preferences
 * ------------------------------------------------------------------
 * Lưu và đọc các tuỳ chọn người dùng (port đã chọn lần trước, v.v.)
 * vào `~/.aiweb2api/preferences.json`.
 * Sử dụng JSON đơn giản thay vì SQLite để available trước khi DB init.
 *
 * Main functions:
 * - loadPreferences()  : Đọc file, trả về object (hoặc {} nếu chưa có)
 * - savePreferences()  : Ghi toàn bộ object xuống file
 * - getLastPort()      : Lấy port đã lưu (trả về undefined nếu chưa có)
 * - saveLastPort()     : Lưu port vừa chọn
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
import * as fs from 'fs';
import * as path from 'path';
import { getAppDataDir } from '../config/paths';

// ─── Paths ──────────────────────────────────────────────────────────────

const PREFS_DIR  = getAppDataDir();
const PREFS_FILE = path.join(PREFS_DIR, 'preferences.json');

// ─── Types ──────────────────────────────────────────────────────────────

export interface Preferences {
  /** Port được chọn lần cuối qua Welcome UI. */
  lastPort?: number;
  /** ngrok static domain nhập qua Welcome UI. */
  ngrokDomain?: string;
  /** ngrok authtoken nhập qua Welcome UI (lưu plaintext trong thư mục dữ liệu người dùng). */
  ngrokAuthtoken?: string;
}

// ─── Helpers ────────────────────────────────────────────────────────────

export function loadPreferences(): Preferences {
  try {
    if (!fs.existsSync(PREFS_FILE)) return {};
    const raw = fs.readFileSync(PREFS_FILE, 'utf8');
    return JSON.parse(raw) as Preferences;
  } catch {
    return {};
  }
}

export function savePreferences(prefs: Preferences): void {
  try {
    if (!fs.existsSync(PREFS_DIR)) {
      fs.mkdirSync(PREFS_DIR, { recursive: true });
    }
    fs.writeFileSync(PREFS_FILE, JSON.stringify(prefs, null, 2), 'utf8');
  } catch {
    // Lỗi ghi file không được crash app
  }
}

export function getLastPort(): number | undefined {
  return loadPreferences().lastPort;
}

/**
 * Lưu port chỉ khi người dùng đã nhập tường minh (khác với default).
 * @param port Port người dùng chọn
 * @param defaultPort Port mặc định ban đầu
 */
export function saveLastPort(port: number, defaultPort: number): void {
  const prefs = loadPreferences();
  if (port !== defaultPort || prefs.lastPort !== undefined) {
    prefs.lastPort = port;
    savePreferences(prefs);
  }
}

export function getTunnelPrefs(): { domain: string; authtoken: string } {
  const prefs = loadPreferences();
  return { domain: prefs.ngrokDomain ?? '', authtoken: prefs.ngrokAuthtoken ?? '' };
}

export function saveTunnelPrefs(domain: string, authtoken: string): void {
  const prefs = loadPreferences();
  prefs.ngrokDomain = domain;
  prefs.ngrokAuthtoken = authtoken;
  savePreferences(prefs);
}

/** Đưa giá trị đã lưu vào process.env để tunnel.service đọc; chỉ ghi đè khi có giá trị. */
export function applyTunnelPrefsToEnv(): void {
  const { domain, authtoken } = getTunnelPrefs();
  if (domain) process.env.NGROK_DOMAIN = domain;
  if (authtoken) process.env.NGROK_AUTHTOKEN = authtoken;
}
