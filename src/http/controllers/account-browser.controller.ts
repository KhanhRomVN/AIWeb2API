/**
 * ------------------------------------------------------------------
 * Account Browser Controller
 * ------------------------------------------------------------------
 * Trạng thái / khởi động browser profile của tài khoản.
 *
 * Main functions:
 * - getAccountBrowserStatus()
 * - startAccountBrowser()
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
import {
  Request,
  Response,
} from 'express';
import {
  getBrowserStatus,
  startBrowserForAccount,
} from '../../infra/browser/browser-instance-manager';
import {
  getAccountById,
} from '../../services/account.service';
import {
  createLogger,
} from '../../utils/logger';

const logger = createLogger('AccountBrowserController');

// ─── Handlers ───────────────────────────────────────────────────────────

// GET /v1/accounts/:id/browser/status
export const getAccountBrowserStatus = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;
    const account = await getAccountById(id);

    if (!account) {
      res.status(404).json({ success: false, message: 'Account not found' });
      return;
    }

    // Check if this is a browser provider (has user_data_dir)
    if (!account.user_data_dir) {
      res.status(200).json({
        success: true,
        data: {
          has_profile: false,
          is_running: false,
          message: 'No browser profile associated with this account',
        },
      });
      return;
    }

    const status = await getBrowserStatus(account.user_data_dir);
    res.status(200).json({
      success: true,
      data: {
        has_profile: true,
        is_running: status.isRunning,
        user_data_dir: account.user_data_dir,
        message: status.isRunning
          ? 'Browser is running'
          : 'Browser is not running',
      },
    });
  } catch (error: any) {
    logger.error('Error getting browser status', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to get browser status',
    });
  }
};

// POST /v1/accounts/:id/browser/start
export const startAccountBrowser = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;
    const account = await getAccountById(id);

    if (!account) {
      res.status(404).json({ success: false, message: 'Account not found' });
      return;
    }

    if (!account.user_data_dir) {
      res.status(400).json({
        success: false,
        message:
          'No browser profile associated with this account. Please complete login first.',
      });
      return;
    }

    const result = await startBrowserForAccount(
      account.user_data_dir,
      account.provider_id,
    );

    res.status(200).json({
      success: true,
      data: result,
      message: 'Browser started successfully',
    });
  } catch (error: any) {
    logger.error('Error starting browser', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to start browser',
    });
  }
};
