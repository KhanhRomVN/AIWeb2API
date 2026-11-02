/**
 * ------------------------------------------------------------------
 * Decision Routes
 * ------------------------------------------------------------------
 * Routes riêng cho decision model.
 *
 * Main routes:
 * - POST /v1/decision/evaluate                  : Đánh giá (accountId trong body)
 * - POST /v1/decision/accounts/:accountId/evaluate : Đánh giá (accountId trong params)
 * - GET  /v1/decision/presets                   : Ví dụ request cho playground
 * - GET  /v1/decision/models                    : Catalogue model + alias
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ─
import express from 'express';

// ── Controllers ─
import {
  evaluate,
  getModels,
  getPresets,
} from '../../controllers/decision.controller';

// ─── Router ─────────────────────────────────────────────────────────────

const router = express.Router();

router.post('/evaluate', evaluate);
router.post('/accounts/:accountId/evaluate', evaluate);
router.get('/presets', getPresets);
router.get('/models', getModels);

export default router;