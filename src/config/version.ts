/**
 * ------------------------------------------------------------------
 * App Version
 * ------------------------------------------------------------------
 * Đọc version từ package.json đúng 1 lần.
 *
 * Lưu ý: giữ `require()` với đường dẫn literal để bundler (tsup/esbuild)
 * inline được package.json vào bundle. Không đổi thành đường dẫn động.
 * ------------------------------------------------------------------
 */

export const FALLBACK_VERSION = '?.?.?';

const readVersion = (): string => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const pkg = require('../../package.json');
    return pkg.version ?? FALLBACK_VERSION;
  } catch {
    // Binary (pkg) không expose package.json — dùng giá trị mặc định.
    return FALLBACK_VERSION;
  }
};

export const APP_VERSION: string = readVersion();
