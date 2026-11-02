/**
 * ------------------------------------------------------------------
 * TypeSafe Errors
 * ------------------------------------------------------------------
 * Phân loại lỗi upstream. Ranh giới quan trọng: "account chết" khác
 * "request lỗi". Gắn nhầm lỗi tạm thời thành lỗi credential sẽ loại
 * account tốt khỏi rotation.
 *
 * Main exports:
 * - TypeSafeErrorKind / TypeSafeError / TypeSafeAuthError
 * - classifyStatus()     : HTTP status → kind
 * - parseErrorMessage()  : Rút message mô tả từ body lỗi
 * - createStatusError()  : Dựng lỗi đã phân loại từ response
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
import { ProviderAuthError, ProviderHttpError } from '../_shared/http';
import { MAX_ERROR_MESSAGE_LENGTH } from './typesafe.constant';

// ─── Types ──────────────────────────────────────────────────────────────

export type TypeSafeErrorKind =
  | 'invalid_credential' // 401/403 — key bị từ chối
  | 'usage_limit' // 402 — hết balance/quota, account vẫn khoẻ
  | 'rate_limited' // 429 — key vẫn tốt
  | 'overloaded' // 529 — service quá tải tạm thời
  | 'bad_request' // 400/422 — body sai, đổi account cũng vô ích
  | 'upstream_unavailable'; // còn lại — đáng thử account khác

/** Lỗi 401/403: kế thừa ProviderAuthError để contract `isAuthError` của hệ thống vẫn chạy. */
export class TypeSafeAuthError extends ProviderAuthError {
  readonly kind: TypeSafeErrorKind = 'invalid_credential';
}

export class TypeSafeError extends ProviderHttpError {
  readonly kind: TypeSafeErrorKind;

  constructor(kind: TypeSafeErrorKind, message: string, statusCode: number) {
    super(message, statusCode);
    this.name = 'TypeSafeError';
    this.kind = kind;
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────

export function classifyStatus(status: number): TypeSafeErrorKind {
  if (status === 401 || status === 403) return 'invalid_credential';
  if (status === 402) return 'usage_limit';
  if (status === 429) return 'rate_limited';
  if (status === 529) return 'overloaded';
  if (status === 400 || status === 422) return 'bad_request';
  return 'upstream_unavailable';
}

function truncate(value: string, limit: number = MAX_ERROR_MESSAGE_LENGTH): string {
  return value.length <= limit ? value : `${value.slice(0, limit)}…`;
}

function firstNonEmptyString(...candidates: unknown[]): string {
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim() !== '') return c;
  }
  return '';
}

/** Body lỗi không có schema cố định → thử lần lượt các key phổ biến, cuối cùng trả raw body. */
export function parseErrorMessage(body: string): string {
  const trimmed = (body || '').trim();
  if (!trimmed) return '';

  let parsed: any;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return truncate(trimmed);
  }
  if (!parsed || typeof parsed !== 'object') return truncate(trimmed);

  const fromError =
    typeof parsed.error === 'string'
      ? parsed.error
      : firstNonEmptyString(
          parsed.error?.message,
          parsed.error?.detail,
          parsed.error?.type,
        );
  const message = firstNonEmptyString(
    fromError,
    parsed.message,
    typeof parsed.detail === 'string' ? parsed.detail : parsed.detail?.message,
    parsed.errors !== undefined ? JSON.stringify(parsed.errors) : '',
  );
  return truncate(message || trimmed);
}

export function createStatusError(status: number, body: string): Error {
  const kind = classifyStatus(status);
  const detail = parseErrorMessage(body) || `upstream returned ${status}`;
  const message = `TypeSafe: ${detail} (HTTP ${status})`;
  if (kind === 'invalid_credential') {
    return new TypeSafeAuthError(message, status);
  }
  return new TypeSafeError(kind, message, status);
}

export function isTypeSafeError(err: unknown): err is TypeSafeError | TypeSafeAuthError {
  return err instanceof TypeSafeError || err instanceof TypeSafeAuthError;
}

/** Câu mô tả cho operator: "bị từ chối" và "bị throttle" cần phản ứng hoàn toàn khác nhau. */
export function describeError(err: unknown): string {
  if (!isTypeSafeError(err)) return err instanceof Error ? err.message : String(err);
  switch (err.kind) {
    case 'invalid_credential':
      return 'Key bị upstream từ chối (401/403), có thể đã hết hạn hoặc bị thu hồi';
    case 'rate_limited':
      return 'Upstream giới hạn tốc độ (429), key vẫn bình thường, thử lại sau';
    case 'overloaded':
      return 'Upstream quá tải (529), key vẫn bình thường, thử lại sau';
    case 'usage_limit':
      return 'Balance hoặc quota đã hết, nạp thêm hoặc chờ reset';
    case 'bad_request':
      return `Upstream từ chối định dạng request: ${err.message}`;
    default:
      return err.message;
  }
}