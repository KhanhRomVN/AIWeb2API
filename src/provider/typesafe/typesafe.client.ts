/**
 * ------------------------------------------------------------------
 * TypeSafe Client
 * ------------------------------------------------------------------
 * HTTP client cho TypeSafe API. Xác thực bằng bearer key thuần: không có
 * fingerprint, signature hay session cookie.
 *
 * Main functions:
 * - evaluate()           : POST /systemone
 * - listModels()         : GET /models
 * - probe()              : Kiểm tra key sống qua /models (miễn phí)
 * - refreshCredential()  : Đổi refresh token lấy key mới (chỉ proxy/gateway)
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
import fetch from 'node-fetch';

import {
  API_PATHS,
  CONTENT_TYPES,
  DEFAULT_BASE_URL,
  DEFAULT_REFRESH_URL,
  HTTP_HEADER_NAMES,
  MAX_MODELS_RESPONSE_BYTES,
  MAX_RESPONSE_BYTES,
  MODELS_TIMEOUT_MS,
  REFRESH_TIMEOUT_MS,
  REQUEST_TIMEOUT_MS,
  USER_AGENT,
} from './typesafe.constant';
import { describeError, TypeSafeError, createStatusError } from './typesafe.errors';
import { DecisionRequest, DecisionResponse, validateRequest } from '../_shared/decision';
import { DEFAULT_MODEL_ID } from '../_shared/decision/models/jev.constant';
import { resolveModel } from '../_shared/decision/models/jev.models';
import {
  TypeSafeCredential,
  TypeSafeProbeResult,
  TypeSafeRemoteModel,
  TypeSafeRotatedCredential,
} from './typesafe.types';

// ─── Internal ───────────────────────────────────────────────────────────

interface RawResult {
  ok: boolean;
  status: number;
  raw: string;
}

function resolveBaseUrl(cred: TypeSafeCredential): string {
  return (cred.baseUrl?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

function buildHeaders(key: string, withBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    [HTTP_HEADER_NAMES.ACCEPT]: CONTENT_TYPES.JSON,
    [HTTP_HEADER_NAMES.USER_AGENT]: USER_AGENT,
  };
  if (key) headers[HTTP_HEADER_NAMES.AUTHORIZATION] = `Bearer ${key}`;
  if (withBody) headers[HTTP_HEADER_NAMES.CONTENT_TYPE] = CONTENT_TYPES.JSON;
  return headers;
}

async function send(
  url: string,
  init: {
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
    timeout: number;
    size: number;
  },
): Promise<RawResult> {
  try {
    const res = await fetch(url, init);
    const raw = await res.text();
    return { ok: res.ok, status: res.status, raw };
  } catch (e) {
    throw new TypeSafeError(
      'upstream_unavailable',
      `TypeSafe: ${(e as Error)?.message || String(e)}`,
      502,
    );
  }
}

function parseJson<T>(raw: string, what: string): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new TypeSafeError(
      'upstream_unavailable',
      `TypeSafe: ${what} trả về body không phải JSON`,
      502,
    );
  }
}

// ─── Evaluate ───────────────────────────────────────────────────────────

export async function evaluate(
  cred: TypeSafeCredential,
  request: DecisionRequest,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<DecisionResponse> {
  const invalid = validateRequest(request);
  if (invalid) throw new TypeSafeError('bad_request', `TypeSafe: ${invalid}`, 400);

  // Chỉ model bị ghi đè (pin theo account hoặc mặc định); state/questions của caller giữ nguyên.
  const requested = cred.model || request.model || DEFAULT_MODEL_ID;
  const body = JSON.stringify({ ...request, model: resolveModel(requested).spec.id });

  const started = Date.now();
  const res = await send(`${resolveBaseUrl(cred)}${API_PATHS.SYSTEMONE}`, {
    method: 'POST',
    headers: buildHeaders(cred.key, true),
    body,
    timeout: timeoutMs,
    size: MAX_RESPONSE_BYTES,
  });
  if (!res.ok) throw createStatusError(res.status, res.raw);

  const parsed = parseJson<DecisionResponse>(res.raw, '/systemone');
  parsed.latencyMs = Date.now() - started;
  return parsed;
}

// ─── Models / Probe ─────────────────────────────────────────────────────

export async function listModels(cred: TypeSafeCredential): Promise<TypeSafeRemoteModel[]> {
  const res = await send(`${resolveBaseUrl(cred)}${API_PATHS.MODELS}`, {
    method: 'GET',
    headers: buildHeaders(cred.key, false),
    timeout: MODELS_TIMEOUT_MS,
    size: MAX_MODELS_RESPONSE_BYTES,
  });
  if (!res.ok) throw createStatusError(res.status, res.raw);

  // Body chuẩn là `{models: [...]}`, nhưng mảng trần cũng từng gặp.
  const parsed = parseJson<{ models?: TypeSafeRemoteModel[] } | TypeSafeRemoteModel[]>(
    res.raw,
    '/models',
  );
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.models)) return parsed.models;
  throw new TypeSafeError('upstream_unavailable', 'TypeSafe: /models trả về body không nhận diện được', 502);
}

/** Dùng /models thay vì evaluate vì evaluate tốn tiền mỗi lần probe, /models thì miễn phí. */
export async function probe(cred: TypeSafeCredential): Promise<TypeSafeProbeResult> {
  const started = Date.now();
  try {
    const models = await listModels(cred);
    const names = models.map((m) => m.name);
    return {
      ok: true,
      authenticated: true,
      latencyMs: Date.now() - started,
      models: names,
      note:
        names.length === 0
          ? 'Đã kết nối nhưng upstream không trả về model nào'
          : `Đã kết nối, gọi được ${names.length} model`,
    };
  } catch (err) {
    return {
      ok: false,
      authenticated: false,
      latencyMs: Date.now() - started,
      models: [],
      note: describeError(err),
    };
  }
}

// ─── Refresh ────────────────────────────────────────────────────────────

interface RefreshFields {
  key?: string;
  api_key?: string;
  access_token?: string;
  token?: string;
  refresh_token?: string;
  expires_in?: number;
}

function pick(...values: Array<string | undefined>): string {
  for (const v of values) {
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
  }
  return '';
}

function parseRotated(raw: string): TypeSafeRotatedCredential {
  const body = parseJson<RefreshFields & { data?: RefreshFields; expires_at?: string }>(
    raw,
    'refresh endpoint',
  );
  const data = body.data ?? {};
  const key = pick(
    body.key, body.api_key, body.access_token, body.token,
    data.key, data.api_key, data.access_token, data.token,
  );
  if (!key) {
    throw new TypeSafeError(
      'upstream_unavailable',
      'TypeSafe: refresh endpoint không trả về key (đã tìm key, api_key, access_token, token, kể cả trong data)',
      502,
    );
  }
  const result: TypeSafeRotatedCredential = {
    key,
    refreshToken: pick(body.refresh_token, data.refresh_token) || undefined,
  };
  const expiresIn = body.expires_in || data.expires_in || 0;
  if (expiresIn > 0) {
    result.expiresAt = new Date(Date.now() + expiresIn * 1000);
  } else if (body.expires_at) {
    const parsed = new Date(body.expires_at);
    if (!Number.isNaN(parsed.getTime())) result.expiresAt = parsed;
  }
  return result;
}

/**
 * POST chung thay vì gọi vendor cố định: API công khai không có refresh endpoint,
 * chỉ có họ route (metering proxy, gateway) với tên field khác nhau. Body gửi mọi
 * cách đặt tên cùng lúc và response được đọc với cùng độ dung sai.
 */
export async function refreshCredential(
  cred: TypeSafeCredential,
  refreshUrl: string = DEFAULT_REFRESH_URL,
): Promise<TypeSafeRotatedCredential> {
  if (!cred.refreshToken) {
    throw createStatusError(401, JSON.stringify({ error: 'account chưa cấu hình Refresh Token' }));
  }
  const res = await send(refreshUrl, {
    method: 'POST',
    headers: buildHeaders(cred.key, true),
    body: JSON.stringify({
      refresh_token: cred.refreshToken,
      refreshToken: cred.refreshToken,
      grant_type: 'refresh_token',
    }),
    timeout: REFRESH_TIMEOUT_MS,
    size: MAX_MODELS_RESPONSE_BYTES,
  });
  if (res.status === 429) {
    throw new TypeSafeError('rate_limited', 'TypeSafe: refresh endpoint trả về 429', 429);
  }
  if (!res.ok) throw createStatusError(res.status, res.raw);
  return parseRotated(res.raw);
}