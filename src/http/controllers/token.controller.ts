/**
 * ------------------------------------------------------------------
 * Token Controller
 * ------------------------------------------------------------------
 * Đếm token bằng tiktoken (utils/tokenizer) cho client.
 *
 * Main functions:
 * - countTexts() : Đếm token cho một mảng text
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import { Request, Response } from 'express';

// ── Utils ──
import { countTokens } from '../../utils/tokenizer';
import { createLogger } from '../../utils/logger';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('TokenController');

// ─── POST /v1/tokens/count ──────────────────────────────────────────
export const countTexts = (req: Request, res: Response) => {
  try {
    const { texts } = req.body ?? {};

    if (!Array.isArray(texts) || texts.some((t) => typeof t !== 'string')) {
      res.status(400).json({
        success: false,
        message: 'texts must be an array of strings',
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: { counts: texts.map((t: string) => countTokens(t)) },
    });
  } catch (error: any) {
    logger.error('Error counting tokens', error);
    res.status(500).json({ success: false, error: error.message });
  }
};