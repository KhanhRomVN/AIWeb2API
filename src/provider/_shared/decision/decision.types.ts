/**
 * ------------------------------------------------------------------
 * Decision Types
 * ------------------------------------------------------------------
 * Type definitions cho decision model (ví dụ Jev), độc lập với provider.
 *
 * Decision model KHÔNG phải chat model: một request = `state` + map `questions` có
 * kiểu, trả về một `answer` có kiểu cho mỗi question. Không streaming,
 * không conversation, không tool calling.
 *
 * Main exports:
 * - DecisionQuestion / DecisionRequest / DecisionAnswer / DecisionResponse / DecisionUsage
 * - DecisionModelSpec / DecisionPreset
 * - DecisionProvider : interface mà provider cung cấp Jev phải implement
 * ------------------------------------------------------------------
 */

export type DecisionQuestionType = 'noul' | 'choice' | 'score';

/**
 * `instructions` có thể là string, object hoặc array; `criteria` đổi hình theo type
 * (noul: object true/false, choice: map option → rubric, score: array 2..10 mức)
 * nên giữ `unknown` và validate theo từng type.
 */
export interface DecisionQuestion {
  type: DecisionQuestionType;
  instructions: unknown;
  criteria?: unknown;
}

export interface DecisionRequest {
  /** Nội dung cần đánh giá: string hoặc dữ liệu có cấu trúc. */
  state: unknown;
  /** Rỗng → điền model mặc định. */
  model?: string;
  /** id do caller chọn → trả về cùng key ở `answers`. */
  questions: Record<string, DecisionQuestion>;
}

export interface DecisionAnswer {
  type: DecisionQuestionType;
  /** noul: xác suất yes từ 0 → 1. */
  noul?: number;
  /** choice: option có xác suất cao nhất. */
  choice?: string;
  /** score: giá trị trung bình có trọng số, có thể nằm giữa các mức. */
  score?: number;
  /** score: map số mức → mô tả. */
  legend?: Record<string, string>;
  /** choice/score: xác suất của từng option/mức. */
  probabilities?: Record<string, number>;
  /** choice/score: độ tin cậy suy ra từ phân phối. */
  confidence?: number;
}

export interface DecisionUsage {
  input_tokens: number;
  output_tokens: number;
}

export interface DecisionResponse {
  /** Id đã version thực sự trả lời, ví dụ `jev-1.13.0`. */
  model: string;
  answers: Record<string, DecisionAnswer>;
  usage: DecisionUsage;
  /** Do gateway đo, không phải upstream báo. */
  latencyMs?: number;
}

export interface DecisionModelSpec {
  /** Tên model client gửi, ví dụ `jev-latest`. */
  id: string;
  /** Id đã version mà tên này đang resolve tới. */
  upstream: string;
  /** `true` nếu là alias di động, `false` nếu là id ghim phiên bản. */
  alias: boolean;
  description: string;
  contextTokens: number;
  stateTokens: number;
}

export interface DecisionPreset {
  id: string;
  title: string;
  description: string;
  request: DecisionRequest;
}

/** Provider nào cung cấp Jev đều implement interface này để route /v1/decision dispatch được. */
export interface DecisionProvider {
  evaluate(credential: string, request: DecisionRequest): Promise<DecisionResponse>;
}