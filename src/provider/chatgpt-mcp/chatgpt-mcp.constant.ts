/**
 * ------------------------------------------------------------------
 * ChatGPT MCP Constants
 * ------------------------------------------------------------------
 * Hằng số dùng chung cho provider ChatGPT MCP: ChatGPT web được điều
 * khiển qua CDP/DOM, còn tool call do ChatGPT gọi ngược vào MCP gateway.
 *
 * Main exports:
 * - PROVIDER_*            : Thông tin provider
 * - MODELS                : Danh sách model (chỉ `chatgpt-default`)
 * - BASE_URL / LOGIN_URL  : URL ChatGPT
 * - SELECTORS             : Selector DOM (tập trung để dễ sửa khi UI đổi)
 * - NEW_CHAT_LABELS / SEND_LABELS / STOP_LABELS : Label i18n của button
 * - TIMING                : Timeout / interval của DOM driver
 * ------------------------------------------------------------------
 */

// ─── Provider Configuration ──────────────────────────────────────────

export const PROVIDER_ID = 'chatgpt-mcp';
export const PROVIDER_NAME = 'ChatGPT MCP';
export const PROVIDER_DESCRIPTION =
  'ChatGPT web điều khiển qua CDP; ChatGPT gọi tool ngược về qua MCP + ngrok Tunnel';
export const PROVIDER_COLOR = '#10A37F';
export const IS_ENABLED = true;
export const WEBSITE_URL = 'https://chatgpt.com';
export const AUTH_METHOD = ['google', 'basic'] as const;
export const CONNECTION_TYPE = 'mcp';
export const IS_PAUSABLE = false;
export const CAN_REGENERATE = false;
export const MAX_INPUT_TOKEN = 100000;
export const PLATFORM = 'web';

export const DEFAULT_MODEL_ID = 'chatgpt-default';

export const MODELS = [
  {
    id: DEFAULT_MODEL_ID,
    name: 'ChatGPT Default',
    is_thinking: false,
    max_context_length: null,
    is_search: false,
    is_image_upload: false,
    is_video_upload: false,
    is_audio_upload: false,
    is_file_upload: false,
    is_larger_content_paste_upload: false,
    is_image_generator: false,
    is_video_generator: false,
    is_deep_research: false,
    description:
      'ChatGPT (model mặc định của tài khoản) — tool call qua MCP connector',
  },
] as const;

// ─── URLs ────────────────────────────────────────────────────────────

export const BASE_URL = 'https://chatgpt.com';
export const LOGIN_URL = 'https://chatgpt.com/';
export const CONVERSATION_PATH_REGEX = /\/c\/([0-9a-fA-F-]{8,})/;

// ─── Tags ────────────────────────────────────────────────────────────

export const USER_CONTENT_TAG_REGEX =
  /<zen-user-content>([\s\S]*?)<\/zen-user-content>/;

// ─── DOM ─────────────────────────────────────────────────────────────

export const SELECTORS = {
  COMPOSER: 'div.ProseMirror[contenteditable="true"]',
  SEND_BUTTON: 'button[type="submit"], button[data-testid="send-button"]',
  STOP_BUTTON: 'button[data-testid="stop-button"]',
  ASSISTANT_MESSAGE: '[data-message-author-role="assistant"]',
} as const;

/** Label hiển thị (lowercase) để tìm button theo text/aria-label, đa ngôn ngữ. */
export const NEW_CHAT_LABELS = ['trò chuyện mới', 'new chat'] as const;
export const SEND_LABELS = ['gửi', 'send'] as const;
export const STOP_LABELS = ['dừng', 'stop'] as const;

// ─── Timing ──────────────────────────────────────────────────────────

export const TIMING = {
  BROWSER_BOOT_MS: 3000,
  PAGE_READY_TIMEOUT_MS: 30000,
  ELEMENT_WAIT_TIMEOUT_MS: 15000,
  POLL_INTERVAL_MS: 400,
  STABLE_DONE_MS: 2500,
  RESPONSE_TIMEOUT_MS: 600000,
  AFTER_NEW_CHAT_MS: 800,
} as const;