/**
 * ------------------------------------------------------------------
 * Provider Registry
 * ------------------------------------------------------------------
 * Quản lý đăng ký và truy xuất các provider instances.
 * Hỗ trợ alias cho các provider, đăng ký proxy handlers,
 * và tự động load providers từ các module con.
 *
 * Main functions:
 * - register()            : Đăng ký một provider và các alias
 * - getProvider()         : Lấy provider theo tên
 * - getAllProviders()     : Lấy danh sách tất cả provider
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──

// ── Types ──
import { Provider } from '../domain/index';

// ── Utils ──
import { createLogger } from '../utils/logger';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('ProviderRegistry');

// ─── Class ──────────────────────────────────────────────────────────────

class ProviderRegistry {
  private providers: Map<string, Provider> = new Map();

  // ─── Register ──────────────────────────────────────────────────────
  register(provider: Provider) {
    const key = provider.name.toLowerCase();
    this.providers.set(key, provider);

    // Create aliases for common variations
    const aliases: string[] = [];

    if (key.includes('.')) {
      aliases.push(key.split('.')[0]);
    }

    // General: remove dots, spaces, replace with dash
    const normalized = key.replace(/[.\s]/g, '-');
    if (normalized !== key) {
      aliases.push(normalized);
    }

    for (const alias of aliases) {
      if (!this.providers.has(alias)) {
        this.providers.set(alias, provider);
      }
    }
  }

  // ─── Getters ────────────────────────────────────────────────────────
  getProvider(name: string): Provider | undefined {
    const key = name.toLowerCase();
    const provider = this.providers.get(key);
    return provider;
  }

  getAllProviders(): Provider[] {
    const unique = new Map<string, Provider>();
    for (const provider of this.providers.values()) {
      if (provider && provider.name) {
        const key = provider.name.toLowerCase();
        if (!unique.has(key)) {
          unique.set(key, provider);
        }
      }
    }
    return Array.from(unique.values());
  }

  // ─── Load Providers (Static) ───────────────────────────────────────
  /**
   * Load providers từ static manifest (providers.ts).
   * Dùng cho production binary (pkg) vì dynamic require() không hoạt động
   * trong môi trường bundled — fs.readdirSync(__dirname) sẽ không tìm thấy
   * subfolder khi toàn bộ code đã được bundle vào 1 file duy nhất.
   */
  loadProvidersStatic(providers: Provider[]) {
    let count = 0;
    for (const provider of providers) {
      if (provider && provider.name) {
        this.register(provider);
        count++;
      } else {
        logger.warn(
          `[Registry] Invalid provider in static list: ${JSON.stringify(provider)}`,
        );
      }
    }
  }
}

export const providerRegistry = new ProviderRegistry();
