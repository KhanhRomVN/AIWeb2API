/**
 * ------------------------------------------------------------------
 * Account Import Controller
 * ------------------------------------------------------------------
 * Import/preview/override tài khoản hàng loạt.
 *
 * Main functions:
 * - previewImport()
 * - importAccounts()
 * - overrideAccount()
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
  importAccounts as importAccountsService,
  previewImportAccounts as previewImportAccountsService,
  overrideAccount as overrideAccountService,
  type AccountInput,
} from '../../services/account.service';
import {
  invalidateProviderCache,
} from '../../services/provider.service';
import {
  createLogger,
} from '../../utils/logger';

const logger = createLogger('AccountImportController');

// ─── Handlers ───────────────────────────────────────────────────────────

// ─── POST /v1/accounts/import/preview ──────────────────────────────
export const previewImport = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const accounts: AccountInput[] = req.body;
    if (!Array.isArray(accounts) || accounts.length === 0) {
      res.status(400).json({
        success: false,
        message: 'Request body must be a non-empty array of accounts',
      });
      return;
    }

    const result = await previewImportAccountsService(accounts);

    res.status(200).json({ success: true, data: result });
  } catch (error: any) {
    logger.error('[previewImport] FAILED — message:', error?.message);
    logger.error('[previewImport] FAILED — stack:', error?.stack);
    logger.error('[previewImport] FAILED — full error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
      debug: error?.message,
    });
  }
};

// ─── POST /v1/accounts/import ──────────────────────────────────────
export const importAccounts = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const accounts: AccountInput[] = req.body;

    if (!Array.isArray(accounts)) {
      res.status(400).json({
        success: false,
        message: 'Request body must be an array of accounts',
        error: {
          code: 'INVALID_INPUT',
          details: { expected: 'array', received: typeof req.body },
        },
        meta: { timestamp: new Date().toISOString() },
      });
      return;
    }

    if (accounts.length === 0) {
      res.status(200).json({
        success: true,
        message: 'No accounts to import',
        data: { imported: 0, skipped: 0, duplicates: [] },
        meta: { timestamp: new Date().toISOString() },
      });
      return;
    }

    try {
      const result = await importAccountsService(accounts);

      // Invalidate provider cache so model lists are refreshed for newly imported accounts
      invalidateProviderCache();

      res.status(200).json({
        success: true,
        message: `Successfully imported ${result.imported} account(s)`,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      logger.error('Error importing accounts', err);
      sendError(res, 500, 'Failed to import accounts', 'DATABASE_ERROR');
    }
  } catch (error) {
    logger.error('Error in importAccounts', error);
    sendError(res, 500, 'Internal server error', 'INTERNAL_ERROR');
  }
};

// ─── POST /v1/accounts/override ─────────────────────────────────────
export const overrideAccount = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { existingId, incoming } = req.body as {
      existingId: string;
      incoming: AccountInput;
    };
    if (!existingId || !incoming) {
      res.status(400).json({
        success: false,
        message: 'existingId and incoming are required',
      });
      return;
    }
    await overrideAccountService(existingId, incoming);
    invalidateProviderCache();
    res.status(200).json({ success: true, message: 'Account overridden' });
  } catch (error) {
    logger.error('Error in overrideAccount', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};
