/**
 * ------------------------------------------------------------------
 * Profile Context
 * ------------------------------------------------------------------
 * Mang thư mục profile Chromium (userDataDir) từ login controller xuống
 * CDPService.launchBrowser() mà không cần sửa signature của từng provider.
 *
 * Main functions:
 * - loginContext                : AsyncLocalStorage giữ userDataDir cho 1 lần login
 * - resolveProfileUserDataDir() : Ghép chromium_profile_dir + tên folder + subpath (nếu có), chặn path traversal
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ─
import { AsyncLocalStorage } from 'async_hooks';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// ── Services ─
import { getAppConfig } from '../../services/config.service';

// ─── Constants ──────────────────────────────────────────────────────────

/** Context của 1 lần login; `userDataDir` undefined = dùng profile tạm mới. */
export const loginContext = new AsyncLocalStorage<{
  userDataDir?: string;
  profileDirectory?: string;
}>();

// ─── Types ──────────────────────────────────────────────────────────────

export interface ResolvedProfile {
  /** Đường dẫn tuyệt đối tới folder profile. Undefined nếu không chọn profile. */
  dir?: string;
  /** Tên profile con (vd: "Profile 2") khi dùng thư mục User Data hệ thống; truyền qua --profile-directory. */
  profileDirectory?: string;
  /** Thông báo lỗi nếu profile_folder không hợp lệ. */
  error?: string;
}

// ─── Functions ──────────────────────────────────────────────────────────

const getChromeUserDataDirs = (): { label: string; path: string }[] => {
  const home = os.homedir();
  let candidates: { label: string; path: string }[];

  switch (process.platform) {
    case 'win32': {
      const local =
        process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
      candidates = [
        {
          label: 'Google Chrome',
          path: path.join(local, 'Google', 'Chrome', 'User Data'),
        },
        {
          label: 'Chromium',
          path: path.join(local, 'Chromium', 'User Data'),
        },
      ];
      break;
    }
    case 'darwin': {
      const support = path.join(home, 'Library', 'Application Support');
      candidates = [
        {
          label: 'Google Chrome',
          path: path.join(support, 'Google', 'Chrome'),
        },
        { label: 'Chromium', path: path.join(support, 'Chromium') },
      ];
      break;
    }
    default: {
      const config = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
      candidates = [
        { label: 'Google Chrome', path: path.join(config, 'google-chrome') },
        { label: 'Chromium', path: path.join(config, 'chromium') },
      ];
    }
  }

  return candidates.filter((c) => fs.existsSync(c.path));
};

/**
 * Ghép `chromium_profile_dir` (từ config) với tên folder do client gửi,
 * rồi append thêm `chromium_profile_subpath` nếu được cấu hình.
 *
 * Cấu trúc kết quả:
 * - Không có subpath: `{chromium_profile_dir}/{profile_folder}/`
 * - Có subpath:       `{chromium_profile_dir}/{profile_folder}/{subpath}/`
 *
 * Nếu `chromium_profile_dir` rỗng/null trong config -> fallback về thư mục User Data mặc định của hệ thống (Chrome/Chromium).
 * Chỉ nhận tên folder cấp 1: từ chối `/`, `\`, `..`, ký tự null, và
 * đường dẫn sau khi resolve phải nằm trực tiếp dưới `base`.
 * Không truyền profile_folder -> trả `{}` (hành vi login mặc định).
 */
export async function resolveProfileUserDataDir(
  profileFolder: unknown,
): Promise<ResolvedProfile> {
  if (
    profileFolder === undefined ||
    profileFolder === null ||
    profileFolder === ''
  ) {
    return {};
  }
  if (typeof profileFolder !== 'string') {
    return { error: 'profile_folder must be a string' };
  }

  const name = profileFolder.trim();
  if (!name || name === '.' || name.includes('..') || /[\\/\0]/.test(name)) {
    return { error: 'Invalid profile_folder' };
  }

  const { chromium_profile_dir, chromium_profile_subpath } =
    await getAppConfig();

  let base: string | undefined;
  if (chromium_profile_dir && chromium_profile_dir.trim()) {
    base = path.resolve(chromium_profile_dir.trim());
  } else {
    // Fallback to default system Chrome user data dir
    const dirs = getChromeUserDataDirs();
    if (dirs.length > 0) {
      base = dirs[0].path;
    }
  }

  if (!base) {
    return {
      error:
        'chromium_profile_dir is not configured and no default Chrome folder found',
    };
  }

  const target = path.resolve(base, name);
  if (path.dirname(target) !== base) {
    return { error: 'Invalid profile_folder' };
  }

  try {
    if (!fs.statSync(target).isDirectory()) {
      return { error: 'Profile folder does not exist' };
    }
  } catch {
    return { error: 'Profile folder does not exist' };
  }

  // Fallback thư mục User Data hệ thống: profile_folder là profile con (--profile-directory), không phải user-data-dir
  if (!(chromium_profile_dir && chromium_profile_dir.trim())) {
    // ASSUMED: Chrome 136+ bỏ qua --remote-debugging-port với user-data-dir mặc định và instance Chrome đang chạy sẽ nuốt tiến trình mới (exit code=0) — nên sao chép profile sang thư mục tạm
    const tempDir = path.join(os.tmpdir(), `aiweb2api-profile-${Date.now()}`);
    fs.mkdirSync(tempDir, { recursive: true });
    const localState = path.join(base, 'Local State');
    if (fs.existsSync(localState)) {
      fs.copyFileSync(localState, path.join(tempDir, 'Local State'));
    }
    fs.cpSync(target, path.join(tempDir, name), {
      recursive: true,
      filter: (src) =>
        !/^(Cache|Code Cache|GPUCache|Service Worker|SingletonLock|SingletonSocket|SingletonCookie)$/.test(
          path.basename(src),
        ),
    });
    return { dir: tempDir, profileDirectory: name };
  }

  // Append subpath nếu được cấu hình — cho phép cấu trúc
  // {profile_folder}/{subpath}/Default/ thay vì {profile_folder}/Default/
  const subpath = chromium_profile_subpath?.trim();
  let finalDir = target;

  if (subpath) {
    const withSubpath = path.join(target, subpath);
    // Kiểm tra xem folder con này có thực sự là một profile hợp lệ không (có file Preferences)
    // Nếu không, coi như subpath sai và bỏ qua, dùng folder gốc.
    const hasProfileData =
      fs.existsSync(path.join(withSubpath, 'Local State')) ||
      fs.existsSync(path.join(withSubpath, 'Default', 'Preferences')) ||
      fs.existsSync(path.join(withSubpath, 'Preferences'));
    if (hasProfileData) {
      finalDir = withSubpath;
    }
  }

  return { dir: finalDir };
}

/**
 * Dò tên profile con (--profile-directory) trong một user-data-dir đã được
 * sao chép sẵn (thư mục tạm). Trả undefined nếu không tìm thấy.
 */
export function detectProfileDirectory(userDataDir: string): string | undefined {
  try {
    const entries = fs.readdirSync(userDataDir, { withFileTypes: true });
    const names = entries
      .filter(
        (e) =>
          e.isDirectory() &&
          fs.existsSync(path.join(userDataDir, e.name, 'Preferences')),
      )
      .map((e) => e.name);
    console.log(`[DEBUG][detectProfileDirectory] candidates=${JSON.stringify(names)}`);
    return names.find((n) => n !== 'Default') ?? names[0];
  } catch {
    return undefined;
  }
}
