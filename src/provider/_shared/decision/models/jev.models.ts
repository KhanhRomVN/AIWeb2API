/**
 * ------------------------------------------------------------------
 * Jev Models
 * ------------------------------------------------------------------
 * Catalogue model Jev. Model được chọn bằng TÊN trong body (không phải
 * mode number), nên catalogue chỉ map tên client gửi → id đã version.
 *
 * Hai loại tên:
 * - Alias (`jev-latest`, `jev-preview`) : trỏ tới release hiện tại, câu trả
 *   lời có thể đổi mà caller không đổi gì.
 * - Id ghim (`jev-1.13.0`)              : cố định, dùng khi đã tune ngưỡng
 *   theo hành vi confidence của 1 release.
 *
 * Main exports:
 * - getBuiltinModels() / getModelIds() / getAliasNames()
 * - lookupModel()  : Resolve tên → spec (hoặc undefined)
 * - resolveModel() : Không bao giờ fail — fallback về model mặc định
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
import {
  DEFAULT_MODEL_ID,
  MODEL_CONTEXT_TOKENS,
  MODEL_JEV_LATEST,
  MODEL_JEV_PREVIEW,
  MODEL_JEV_VERSIONED,
  MODEL_STATE_TOKENS,
} from './jev.constant';
import { DecisionModelSpec } from '../decision.types';

// ─── Catalogue ──────────────────────────────────────────────────────────

const BUILTIN_MODELS: readonly DecisionModelSpec[] = [
  {
    id: MODEL_JEV_LATEST,
    upstream: MODEL_JEV_VERSIONED,
    alias: true,
    description:
      'Bản stable mới nhất, mặc định của SDK chính thức. Alias di chuyển theo release nên câu trả lời có thể đổi.',
    contextTokens: MODEL_CONTEXT_TOKENS,
    stateTokens: MODEL_STATE_TOKENS,
  },
  {
    id: MODEL_JEV_PREVIEW,
    upstream: MODEL_JEV_VERSIONED,
    alias: true,
    description:
      'Bản mới nhất kể cả preview. Khi chưa có preview thì trỏ cùng model với jev-latest.',
    contextTokens: MODEL_CONTEXT_TOKENS,
    stateTokens: MODEL_STATE_TOKENS,
  },
  {
    id: MODEL_JEV_VERSIONED,
    upstream: MODEL_JEV_VERSIONED,
    alias: false,
    description:
      'Ghim phiên bản 1.13. Dùng khi cần tune ngưỡng theo hành vi confidence của một release cụ thể.',
    contextTokens: MODEL_CONTEXT_TOKENS,
    stateTokens: MODEL_STATE_TOKENS,
  },
];

/**
 * Tên khác mà client có thể gửi: dạng prefix của gateway (`typesafe/jev`) và
 * tên model của hãng khác, để client hardcode `gpt-4o` vẫn có câu trả lời
 * thay vì lỗi. Tên không biết sẽ fallback về mặc định (xem resolveModel).
 */
const ALIAS_MODELS: Readonly<Record<string, string>> = {
  'typesafe/jev': MODEL_JEV_LATEST,
  'typesafe/jev-latest': MODEL_JEV_LATEST,
  'typesafe-ai/jev': MODEL_JEV_LATEST,
  'typesafe/jev-preview': MODEL_JEV_PREVIEW,
  'typesafe/jev-1.13.0': MODEL_JEV_VERSIONED,
  jev: MODEL_JEV_LATEST,
  'typesafe/jev:nitro': MODEL_JEV_LATEST,
  'typesafe/jev:free': MODEL_JEV_LATEST,

  'gpt-4': MODEL_JEV_LATEST,
  'gpt-4o': MODEL_JEV_LATEST,
  'gpt-4o-mini': MODEL_JEV_LATEST,
  'gpt-4-turbo': MODEL_JEV_LATEST,
  'gpt-3.5-turbo': MODEL_JEV_LATEST,
  'gpt-5': MODEL_JEV_LATEST,
  'claude-3-5-sonnet': MODEL_JEV_LATEST,
  'claude-sonnet-4': MODEL_JEV_LATEST,
  'claude-opus-4': MODEL_JEV_LATEST,
  'claude-3-haiku': MODEL_JEV_LATEST,
  'deepseek-chat': MODEL_JEV_LATEST,
  'deepseek-reasoner': MODEL_JEV_LATEST,
  o1: MODEL_JEV_LATEST,
  'o3-mini': MODEL_JEV_LATEST,
};

// ─── Public API ─────────────────────────────────────────────────────────

export function getBuiltinModels(): DecisionModelSpec[] {
  return BUILTIN_MODELS.map((m) => ({ ...m }));
}

export function getModelIds(): string[] {
  return BUILTIN_MODELS.map((m) => m.id);
}

/** Toàn bộ tên ngoài catalogue mà gateway chấp nhận → id catalogue mà nó resolve tới. */
export function getAliasNames(): Record<string, string> {
  return { ...ALIAS_MODELS };
}

function exactModel(key: string): DecisionModelSpec | undefined {
  const target = ALIAS_MODELS[key] ?? key;
  const found = BUILTIN_MODELS.find((m) => m.id === target);
  if (found) return { ...found };

  // Id version ngoài catalogue vẫn được upstream chấp nhận → cho operator
  // ghim release trước khi catalogue này biết tới nó.
  if (target.startsWith('jev-')) {
    return {
      id: target,
      upstream: target,
      alias: false,
      description: 'Id version ngoài catalogue, do upstream tự resolve',
      contextTokens: MODEL_CONTEXT_TOKENS,
      stateTokens: MODEL_STATE_TOKENS,
    };
  }
  return undefined;
}

export function lookupModel(name: string): DecisionModelSpec | undefined {
  const key = (name || '').trim().toLowerCase();
  if (!key) return undefined;

  const direct = exactModel(key);
  if (direct) return direct;

  // Suffix `:free` / `:nitro` chỉ là routing hint, chỉ strip sau khi tra trực tiếp thất bại.
  const colon = key.lastIndexOf(':');
  if (colon >= 0) {
    const stripped = exactModel(key.slice(0, colon));
    if (stripped) return stripped;
  }

  const slash = key.lastIndexOf('/');
  if (slash >= 0) {
    const unprefixed = exactModel(key.slice(slash + 1));
    if (unprefixed) return unprefixed;
  }
  return undefined;
}

/** Không bao giờ fail. `understood=false` nghĩa là đã fallback về model mặc định. */
export function resolveModel(name: string): {
  spec: DecisionModelSpec;
  understood: boolean;
} {
  const found = lookupModel(name);
  if (found) return { spec: found, understood: true };

  const fallback = lookupModel(DEFAULT_MODEL_ID) as DecisionModelSpec;
  return { spec: fallback, understood: false };
}