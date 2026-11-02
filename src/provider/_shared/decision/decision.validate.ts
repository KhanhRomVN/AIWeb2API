/**
 * ------------------------------------------------------------------
 * Decision Validate
 * ------------------------------------------------------------------
 * Kiểm tra phần gateway chịu trách nhiệm. Không lặp lại schema upstream
 * (422 của upstream chính xác hơn) — chỉ bắt trường hợp không có gì để gửi.
 *
 * Main exports:
 * - validateRequest() : Trả message lỗi hoặc null nếu hợp lệ
 * ------------------------------------------------------------------
 */

import { QUESTION_TYPES } from './decision.constant';
import { DecisionRequest } from './decision.types';

export function validateRequest(request: DecisionRequest): string | null {
  if (request.state === undefined || request.state === null) {
    return 'state is required';
  }
  const questions = request.questions;
  if (!questions || typeof questions !== 'object' || Object.keys(questions).length === 0) {
    return 'questions must contain at least one question';
  }
  const types: string[] = Object.values(QUESTION_TYPES);
  for (const [id, q] of Object.entries(questions)) {
    if (!q || !q.type) {
      return `question "${id}" has no type (expected noul, choice or score)`;
    }
    if (!types.includes(q.type)) {
      return `question "${id}" has unknown type "${q.type}" (expected noul, choice or score)`;
    }
    if (q.instructions === undefined || q.instructions === null || q.instructions === '') {
      return `question "${id}" has no instructions`;
    }
    if (
      (q.type === QUESTION_TYPES.CHOICE || q.type === QUESTION_TYPES.SCORE) &&
      (q.criteria === undefined || q.criteria === null)
    ) {
      return `question "${id}" is a ${q.type} and needs criteria`;
    }
  }
  return null;
}