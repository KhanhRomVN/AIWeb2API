/**
 * ------------------------------------------------------------------
 * Account Presence Controller
 * ------------------------------------------------------------------
 * Heartbeat/release presence của cửa sổ đang dùng account.
 *
 * Main functions:
 * - heartbeatAccountPresence()
 * - releaseAccountPresence()
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
import {
  Request,
  Response,
} from 'express';
import {
  sendError,
} from '../responses';
import {
  heartbeatPresence,
  releasePresence,
} from '../../services/presence.service';
import {
  createLogger,
} from '../../utils/logger';

const logger = createLogger('AccountPresenceController');

// ─── Handlers ───────────────────────────────────────────────────────────

// POST /v1/accounts/:id/presence
// Webview gọi định kỳ để báo "cửa sổ này đang active account X".
// Body: { clientId: string }. Trả về số cửa sổ KHÁC đang active account đó.
export const heartbeatAccountPresence = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;
    const { clientId, projectName } = req.body || {};

    if (!id || typeof clientId !== 'string' || !clientId) {
      sendError(res, 400, 'account id and clientId are required', 'INVALID_INPUT');
      return;
    }

    const others = heartbeatPresence(id, clientId, projectName);
    res.status(200).json({
      success: true,
      data: { account_id: id, used_by_windows: others },
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    logger.error('Error in heartbeatAccountPresence', error);
    sendError(res, 500, 'Internal server error', 'INTERNAL_ERROR');
  }
};

// DELETE /v1/accounts/:id/presence?clientId=...
export const releaseAccountPresence = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;
    const clientId = (req.query.clientId as string) || null;

    if (!id || !clientId) {
      sendError(res, 400, 'account id and clientId are required', 'INVALID_INPUT');
      return;
    }

    releasePresence(id, clientId);
    res.status(200).json({
      success: true,
      data: { account_id: id },
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    logger.error('Error in releaseAccountPresence', error);
    sendError(res, 500, 'Internal server error', 'INTERNAL_ERROR');
  }
};

// ─── POST /v1/accounts/:id/refresh-token ────────────────────────────
