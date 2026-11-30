/**
 * ------------------------------------------------------------------
 * TypeSafe Provider
 * ------------------------------------------------------------------
 * Provider cho TypeSafe (Jev) — một DECISION MODEL, không phải chat model.
 * Mỗi lần gọi là 1 round trip trả về giá trị có kiểu để code rẽ nhánh.
 *
 * Main features:
 * - evaluate()       : Gọi /systemone trực tiếp (dùng bởi route riêng)
 * - handleMessage()  : Facade cho chat route — content của message cuối
 *                      phải là JSON `{ state, questions, model? }`
 * - getModels()      : Xác thực key qua /models rồi trả catalogue
 * - getUserProfile() : Nhãn account (TypeSafe không có profile)
 * - refreshToken()   : Đổi refresh token lấy key mới (nếu có endpoint)
 * - probe()          : Kiểm tra key sống (miễn phí)
 *
 * Credential: chuỗi key thô hoặc JSON
 * `{ key, refreshToken?, baseUrl?, model?, identifier? }`.
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── Types ──
import { Provider, SendMessageOptions } from '../../domain';

// ── Utils ──
import { createLogger } from '../../utils/logger';

// ── Shared ──
import { DEFAULT_PROVIDER_CONFIG } from '../_shared/default-provider-config';

// ── TypeSafe ──
import { evaluate, listModels, probe, refreshCredential } from './typesafe.client';
import {
  ANTI_SYSTEM_PROMPT_INJECTION,
  AUTH_METHOD,
  CAN_REGENERATE,
  CONNECTION_TYPE,
  IS_ENABLED,
  IS_PAUSABLE,
  MAX_INPUT_TOKEN,
  PROVIDER_COLOR,
  PROVIDER_DESCRIPTION,
  PROVIDER_ID,
  PROVIDER_NAME,

  WEBSITE_URL,
} from './typesafe.constant';
import { accountLabel, parseCredential, validateCredential } from './typesafe.credential';
import { TypeSafeError } from './typesafe.errors';
import { DecisionProvider, DecisionRequest, DecisionResponse } from '../_shared/decision';
import { getBuiltinModels } from '../_shared/decision/models/jev.models';
import {
  TypeSafeProbeResult,
  TypeSafeRotatedCredential,
} from './typesafe.types';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('TypeSafeProvider');

// ─── Helpers ────────────────────────────────────────────────────────────

/** Content message cuối → request. Chấp nhận JSON bọc trong code fence. */
function parseMessageRequest(content: string, model: string): DecisionRequest {
  const stripped = (content || '')
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/g, '')
    .trim();

  let parsed: any;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    parsed = null;
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.questions) {
    throw new TypeSafeError(
      'bad_request',
      'TypeSafe là decision model: message phải là JSON { "state": ..., "questions": {...} }. ' +
        'Hoặc dùng route riêng POST /v1/typesafe/evaluate.',
      400,
    );
  }
  return {
    state: parsed.state,
    questions: parsed.questions,
    model: parsed.model || model,
  };
}

// ─── Provider Class ────────────────────────────────────────────────────

export class TypeSafeProvider implements Provider, DecisionProvider {
  name = PROVIDER_NAME;

  static config = {
    ...DEFAULT_PROVIDER_CONFIG,
    provider_id: PROVIDER_ID,
    provider_name: PROVIDER_NAME,
    is_enabled: IS_ENABLED,
    website_url: WEBSITE_URL,
    auth_method: AUTH_METHOD,
    connection_type: CONNECTION_TYPE,
    models: [],
    is_pausable: IS_PAUSABLE,
    description: PROVIDER_DESCRIPTION,
    color: PROVIDER_COLOR,
    anti_system_prompt_injection: ANTI_SYSTEM_PROMPT_INJECTION,
    can_regenerate: CAN_REGENERATE,

    max_input_token: MAX_INPUT_TOKEN,
  };

  // ─── Evaluate ──────────────────────────────────────────────────────

  async evaluate(credential: string, request: DecisionRequest): Promise<DecisionResponse> {
    return evaluate(parseCredential(credential), request);
  }

  // ─── Handle Message ────────────────────────────────────────────────

  async handleMessage(options: SendMessageOptions): Promise<void> {
    const { credential, messages, model, onContent, onMetadata, onDone, onError } = options;

    try {
      const cred = parseCredential(credential);
      const lastMessage = messages[messages.length - 1];
      const request = parseMessageRequest(lastMessage?.content || '', model);

      const response = await evaluate(cred, request);

      if (onMetadata) {
        onMetadata({
          model: response.model,
          usage: response.usage,
          latency_ms: response.latencyMs,
        });
      }
      onContent(JSON.stringify(response.answers, null, 2));
      onDone();
    } catch (err: any) {
      logger.error('[TypeSafe] Error in handleMessage:', err);
      onError(err);
    }
  }

  // ─── Models ────────────────────────────────────────────────────────

  /**
   * Gọi /models trước để xác thực key (throw nếu fail, không trả danh sách giả),
   * rồi trả catalogue cùng các id `jev-*` upstream báo mà catalogue chưa biết.
   */
  async getModels(credential: string): Promise<any[]> {
    const remote = await listModels(parseCredential(credential));
    const catalogue = getBuiltinModels();
    const known = new Set(catalogue.map((m) => m.id));

    const extra = remote
      .filter((m) => m.name && !known.has(m.name))
      .map((m) => ({
        id: m.name,
        upstream: m.name,
        alias: false,
        description: m.description || m.name,
        contextTokens: 0,
        stateTokens: 0,
      }));

    return [...catalogue, ...extra].map((m) => ({
      id: m.id,
      name: m.id,
      is_thinking: false,
      max_context_length: m.contextTokens || null,
      is_search: false,
      is_image_upload: false,
      is_video_upload: false,
      is_audio_upload: false,
      is_file_upload: false,
      is_larger_content_paste_upload: false,
      is_image_generator: false,
      is_video_generator: false,
      is_deep_research: false,
      description: m.description,
    }));
  }

  // ─── Profile / Probe / Refresh ─────────────────────────────────────

  async getUserProfile(
    credential: string,
  ): Promise<{ email: string | null; name?: string; id?: string }> {
    const cred = parseCredential(credential);
    const label = accountLabel(cred);
    return { email: null, name: label || undefined, id: label || undefined };
  }

  async probe(credential: string): Promise<TypeSafeProbeResult> {
    const cred = parseCredential(credential);
    const invalid = validateCredential(cred.key);
    if (invalid) {
      return { ok: false, authenticated: false, latencyMs: 0, models: [], note: invalid };
    }
    return probe(cred);
  }

  async refreshToken(refreshToken: string): Promise<TypeSafeRotatedCredential> {
    return refreshCredential({ key: '', refreshToken });
  }
}

export default new TypeSafeProvider();