/**
 * ------------------------------------------------------------------
 * Decision Constants
 * ------------------------------------------------------------------
 * Constant chung của decision model (Jev và các model cùng loại sau này).
 * Decision model KHÔNG phải chat model: nhận `state` + map `questions`
 * có kiểu, trả về `answer` có kiểu cho mỗi question.
 *
 * Main exports:
 * - QUESTION_TYPES : noul | choice | score
 * ------------------------------------------------------------------
 */

export const QUESTION_TYPES = {
  NOUL: 'noul',
  CHOICE: 'choice',
  SCORE: 'score',
} as const;
