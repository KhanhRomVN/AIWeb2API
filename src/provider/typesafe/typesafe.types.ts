/**
 * ------------------------------------------------------------------
 * TypeSafe Types
 * ------------------------------------------------------------------
 * Type riêng của provider TypeSafe (credential, models upstream, refresh,
 * probe). Type của model Jev (request/answer/response...) nằm ở
 * `../_shared/jev` vì Jev là model dùng chung nhiều provider.
 *
 * Main exports:
 * - TypeSafeCredential        : Credential đã parse (bearer key + tuỳ chọn)
 * - TypeSafeRemoteModel       : Item của GET /models
 * - TypeSafeRotatedCredential : Kết quả refresh
 * - TypeSafeProbeResult       : Kết quả kiểm tra key
 * ------------------------------------------------------------------
 */

// ─── Credential ─────────────────────────────────────────────────────────

/**
 * - `key`          : Bearer token — toàn bộ danh tính của account.
 * - `refreshToken` : Tuỳ chọn; chỉ các proxy/gateway có endpoint refresh mới cấp.
 * - `baseUrl`      : Ghi đè host theo từng account (kèm prefix version).
 * - `model`        : Ghim account vào 1 model, ghi đè model client yêu cầu.
 * - `identifier`   : Nhãn dễ đọc cho console.
 */
export interface TypeSafeCredential {
  key: string;
  refreshToken?: string;
  baseUrl?: string;
  model?: string;
  identifier?: string;
}

// ─── Models ─────────────────────────────────────────────────────────────

export interface TypeSafeRemoteModel {
  name: string;
  description?: string;
  release_date?: string;
}

// ─── Refresh / Probe ────────────────────────────────────────────────────

export interface TypeSafeRotatedCredential {
  key: string;
  /** Rỗng nếu endpoint chỉ cấp lại key. */
  refreshToken?: string;
  expiresAt?: Date;
}

export interface TypeSafeProbeResult {
  ok: boolean;
  /** Phân biệt key sống với endpoint không tới được / key bị từ chối. */
  authenticated: boolean;
  latencyMs: number;
  models: string[];
  note: string;
}