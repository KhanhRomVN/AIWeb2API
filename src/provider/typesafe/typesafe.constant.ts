/**
 * ------------------------------------------------------------------
 * TypeSafe Constants
 * ------------------------------------------------------------------
 * Constant dùng chung cho TypeSafe provider (Jev decision model).
 *
 * Main exports:
 * - PROVIDER_ID / PROVIDER_NAME / IS_ENABLED / WEBSITE_URL ...
 * - DEFAULT_BASE_URL / API_PATHS / DEFAULT_REFRESH_URL
 * - TIMEOUTS / LIMITS
 * ------------------------------------------------------------------
 */

// ─── Provider Configuration ──────────────────────────────────────────

export const PROVIDER_ID = 'typesafe';
export const PROVIDER_NAME = 'TypeSafe';
export const PROVIDER_DESCRIPTION =
  'Decision model (Jev): trả về câu trả lời có kiểu (noul/choice/score) kèm xác suất';
export const PROVIDER_COLOR = '#4F46E5';
export const IS_ENABLED = true;
export const WEBSITE_URL = 'https://typesafe.dev';
/** Rỗng = no auth = không cần account (client dựa vào đây để biết). */
export const AUTH_METHOD: readonly string[] = [];
export const CONNECTION_TYPE = 'https';
export const IS_PAUSABLE = false;
export const MAX_INPUT_TOKEN = 32000;
export const CAN_REGENERATE = false;
export const ANTI_SYSTEM_PROMPT_INJECTION = false;

// ─── API Configuration ───────────────────────────────────────────────

/** Đã gồm prefix `/v1` vì mọi route/SDK chính thức đều dùng `https://api.typesafe.ai/v1/...`. */
export const DEFAULT_BASE_URL = 'https://api.typesafe.ai/v1';

export const API_PATHS = {
  /** Endpoint inference duy nhất — `model` trong body chọn model. */
  SYSTEMONE: '/systemone',
  /** Liệt kê model của key; có xác thực nên cũng dùng làm health check miễn phí. */
  MODELS: '/models',
  /** Chỉ tồn tại ở metering proxy / gateway, không có trong API công khai. */
  REFRESH: '/auth/refresh',
} as const;

export const DEFAULT_REFRESH_URL = 'https://api.typesafe.ai/v1/auth/refresh';

export const USER_AGENT = 'AIWeb2API-TypeSafe/1.0';

export const HTTP_HEADER_NAMES = {
  AUTHORIZATION: 'Authorization',
  CONTENT_TYPE: 'Content-Type',
  ACCEPT: 'Accept',
  USER_AGENT: 'User-Agent',
} as const;

export const CONTENT_TYPES = {
  JSON: 'application/json',
} as const;

// ─── Timeouts / Limits ───────────────────────────────────────────────

export const REQUEST_TIMEOUT_MS = 60000;
export const MODELS_TIMEOUT_MS = 30000;
export const REFRESH_TIMEOUT_MS = 30000;

/** Trần body response (byte) — vượt mức này là sai host, không phải response hợp lệ. */
export const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;
export const MAX_MODELS_RESPONSE_BYTES = 4 * 1024 * 1024;
export const MAX_ERROR_MESSAGE_LENGTH = 400;

export const MIN_KEY_LENGTH = 8;
export const KEY_LABEL_LENGTH = 12;