/**
 * ------------------------------------------------------------------
 * Token Routes
 * ------------------------------------------------------------------
 * Routes cho API đếm token.
 *
 * Main routes:
 * - POST /v1/tokens/count : Đếm token cho một mảng text
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import { Router } from 'express';

// ── Controllers ──
import { countTexts } from '../controllers/token.controller';

// ─── Router ─────────────────────────────────────────────────────────────

const router = Router();

router.post('/count', countTexts);

export default router;