/**
 * ------------------------------------------------------------------
 * HTTP Responses
 * ------------------------------------------------------------------
 * Helper tạo response lỗi chuẩn `{ success, message, error, meta }`.
 *
 * Main functions:
 * - sendError() : Gửi response lỗi với status, message và error code
 * ------------------------------------------------------------------
 */
import type { Response } from 'express';

export const sendError = (
  res: Response,
  status: number,
  message: string,
  code: string,
): void => {
  res.status(status).json({
    success: false,
    message,
    error: { code },
    meta: { timestamp: new Date().toISOString() },
  });
};
