/**
 * ------------------------------------------------------------------
 * TypeSafe Credential
 * ------------------------------------------------------------------
 * Parse / chuẩn hoá / kiểm tra shape của credential. Chỉ kiểm tra được
 * key có hình dạng hợp lệ hay không — key còn sống hay không chỉ upstream
 * mới trả lời được (xem client.probe()).
 *
 * Credential format: chuỗi key thô, hoặc JSON
 * `{ key, refreshToken?, baseUrl?, model?, identifier? }`.
 *
 * Main exports:
 * - parseCredential()    : string → TypeSafeCredential
 * - normalizeKey()       : Gỡ `Bearer `, dấu nháy, khoảng trắng
 * - validateCredential() : Trả message lỗi tiếng Việt hoặc null nếu dùng được
 * - maskKey() / accountLabel()
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
import { createLogger } from '../../utils/logger';
import { parseTokenCredential } from '../_shared/auth';
import { KEY_LABEL_LENGTH, MIN_KEY_LENGTH } from './typesafe.constant';
import { TypeSafeCredential } from './typesafe.types';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('TypeSafeCredential');

interface TypeSafeBase {
  accessToken: string;
  refreshToken: string;
  jsonPayload?: Record<string, unknown>;
}

// ─── Helpers ────────────────────────────────────────────────────────────

/** Làm sạch phần trang trí khi paste: header `Bearer`, dấu nháy từ JSON/shell export. */
export function normalizeKey(raw: string): string {
  let value = (raw || '').trim();
  value = value.replace(/^bearer\s+/i, '').trim();
  value = value.replace(/^["']+|["']+$/g, '');
  return value.trim();
}

export function validateCredential(raw: string): string | null {
  const value = normalizeKey(raw);
  if (!value) return 'API Key không được để trống';
  if (/\s/.test(value)) {
    return 'API Key có khoảng trắng, hãy chắc chắn đã copy đúng Key chứ không phải cả dòng header';
  }
  if (/^https?:\/\//i.test(value)) return 'Đây là URL, không phải API Key';
  if (value.includes('@')) return 'Đây là địa chỉ email, không phải API Key';
  if (value.length < MIN_KEY_LENGTH) {
    return `API Key quá ngắn (${value.length} ký tự), có vẻ chưa đầy đủ`;
  }
  return null;
}

function pickString(
  payload: Record<string, unknown>,
  keys: readonly string[],
): string | undefined {
  for (const k of keys) {
    const v = payload[k];
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
  }
  return undefined;
}

export function parseCredential(credential: string): TypeSafeCredential {
  const result = parseTokenCredential<TypeSafeBase>(credential, {
    accessKeys: ['key', 'apiKey', 'api_key', 'token'],
    refreshKeys: ['refreshToken', 'refresh_token'],
    logger,
    label: 'TypeSafe',
  });
  const payload = result.jsonPayload ?? {};

  return {
    key: normalizeKey(result.accessToken),
    refreshToken: result.refreshToken || undefined,
    baseUrl: pickString(payload, ['baseUrl', 'base_url']),
    model: pickString(payload, ['model']),
    identifier: pickString(payload, ['identifier', 'label']),
  };
}

/** Chỉ lộ đủ để phân biệt 2 account — key chính là credential. */
export function maskKey(key: string): string {
  const value = (key || '').trim();
  if (!value) return '(no key)';
  return value.length > KEY_LABEL_LENGTH
    ? `${value.slice(0, KEY_LABEL_LENGTH)}…`
    : value;
}

export function accountLabel(cred: TypeSafeCredential): string {
  if (cred.identifier) return cred.identifier;
  let key = normalizeKey(cred.key);
  if (!key) return '';
  let prefix = 'acct-';
  if (key.startsWith('jv_live_')) {
    prefix = 'acct-jv-';
    key = key.slice('jv_live_'.length);
  }
  return prefix + (key.length > 8 ? key.slice(0, 8) : key);
}