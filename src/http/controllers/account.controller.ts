/**
 * ------------------------------------------------------------------
 * Account Controller
 * ------------------------------------------------------------------
 * CRUD tài khoản provider.
 *
 * Main functions:
 * - addAccount()
 * - updateAccountHandler()
 * - getAccountByIdHandler()
 * - getAccounts()
 * - deleteAccount()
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
  getAccountById,
  getAccountByIdOrEmailProvider,
  getAccounts as getAccountsService,
  createAccount,
  updateAccount,
  updateAccountEditableFields,
  updateAccountUserDataDir,
  removeAccount,
  type AccountInput,
} from '../../services/account.service';
import { accountRefreshService } from '../../services/account-refresh.service';
import {
  providerRegistry,
} from '../../provider/registry';
import {
  invalidateProviderCache,
} from '../../services/provider.service';
import {
  queryAccountStatsByPeriod,
} from '../../repositories/metrics.repository';
import {
  countOtherWindows,
  getOtherWindowProjects,
} from '../../services/presence.service';
import {
  createLogger,
} from '../../utils/logger';

const logger = createLogger('AccountController');

// ─── Handlers ───────────────────────────────────────────────────────────

// POST /v1/accounts
export const addAccount = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const account: AccountInput = req.body;

    if (!account || typeof account !== 'object' || Array.isArray(account)) {
      res.status(400).json({
        success: false,
        message: 'Request body must be a single account object',
        error: {
          code: 'INVALID_INPUT',
          details: { expected: 'object', received: typeof req.body },
        },
        meta: { timestamp: new Date().toISOString() },
      });
      return;
    }

    if (
      !account.provider_id ||
      !account.email ||
      (!account.credential && !account.user_data_dir)
    ) {
      sendError(res, 400, 'Missing required fields: provider_id, email, and either credential or user_data_dir', 'INVALID_INPUT');
      return;
    }

    const existing = await getAccountByIdOrEmailProvider(
      account.id,
      account.email,
      account.provider_id,
    );

    if (existing) {
      try {
        if (account.credential) {
          updateAccount(existing.id, account.credential);
        }
        if (account.user_data_dir) {
          updateAccountUserDataDir(existing.id, account.user_data_dir);
        }
        if (account.auth_method !== undefined) {
          await updateAccountEditableFields(existing.id, {
            auth_method: account.auth_method ?? null,
          });
        }
        // Invalidate provider cache so model list is refreshed with the updated credential
        invalidateProviderCache();
        res.status(200).json({
          success: true,
          message: 'Account credential updated successfully',
          data: {
            id: existing.id,
            email: existing.email,
            provider_id: existing.provider_id,
            action: 'updated',
          },
          meta: { timestamp: new Date().toISOString() },
        });
      } catch (updateErr) {
        logger.error('Error updating account credential', updateErr);
        res.status(500).json({
          success: false,
          message: 'Failed to update account credential',
          error: { code: 'DATABASE_ERROR' },
        });
      }
      return;
    }

    try {
      const id = await createAccount(account);
      // Invalidate provider cache so model list is refreshed for the newly added account
      invalidateProviderCache();

      res.status(201).json({
        success: true,
        message: 'Account created successfully',
        data: {
          id,
          email: account.email,
          provider_id: account.provider_id,
          action: 'created',
        },
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (insertErr) {
      logger.error('Error inserting account', insertErr);
      res.status(500).json({
        success: false,
        message: 'Failed to create account',
        error: { code: 'DATABASE_ERROR' },
      });
    }
  } catch (error) {
    logger.error('Error in addAccount', error);
    sendError(res, 500, 'Internal server error', 'INTERNAL_ERROR');
  }
};

// PUT /v1/accounts/:id
// Cập nhật email và/hoặc credential của một account đã tồn tại.
export const updateAccountHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;
    const { email, credential } = req.body || {};

    if (!id) {
      sendError(res, 400, 'Account ID is required', 'INVALID_INPUT');
      return;
    }

    if (email === undefined && credential === undefined) {
      sendError(res, 400, 'At least one field (email or credential) is required', 'INVALID_INPUT');
      return;
    }

    if (email !== undefined && (typeof email !== 'string' || !email.trim())) {
      sendError(res, 400, 'email must be a non-empty string', 'INVALID_INPUT');
      return;
    }

    if (credential !== undefined && typeof credential !== 'string') {
      sendError(res, 400, 'credential must be a string', 'INVALID_INPUT');
      return;
    }

    const fields: { email?: string; credential?: string | null } = {};
    if (email !== undefined) fields.email = email.trim();
    if (credential !== undefined) fields.credential = credential;

    const updated = await updateAccountEditableFields(id, fields);
    if (!updated) {
      sendError(res, 404, 'Account not found', 'NOT_FOUND');
      return;
    }

    // Invalidate provider cache so model list is refreshed with the updated credential
    invalidateProviderCache();

    res.status(200).json({
      success: true,
      message: 'Account updated successfully',
      data: { id },
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    logger.error('Error in updateAccount', error);
    sendError(res, 500, 'Internal server error', 'INTERNAL_ERROR');
  }
};

// GET /v1/accounts/:id
export const getAccountByIdHandler = async (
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

    // usage được ghi trực tiếp vào DB → trả thẳng, không cần compute.
    const computedUsage = account.usage ?? null;

    res.status(200).json({
      success: true,
      data: { ...account, usage: computedUsage },
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    logger.error('Error in getAccountByIdHandler', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// GET /v1/accounts
export const getAccounts = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const email = req.query.email as string;
    const provider_id = req.query.provider_id as string;
    const sort_by = (req.query.sort_by as string) || 'email';
    const order =
      (req.query.order as string)?.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
    const clientId = (req.query.clientId as string) || null;

    const { rows, total } = await getAccountsService({
      page,
      limit,
      email,
      provider_id,
      sort_by,
      order: order as 'ASC' | 'DESC',
    });

    const now = new Date();
    const startOfDay = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    ).getTime();
    const endOfDay = startOfDay + 24 * 60 * 60 * 1000 - 1;
    const periodStats = await queryAccountStatsByPeriod(startOfDay, endOfDay);
    const statsMap = new Map(
      periodStats.map((s: any) => [
        s.id,
        {
          period_requests: s.total_requests ?? 0,
          period_tokens: s.total_tokens ?? 0,
        },
      ]),
    );

    const accountsWithStatus = rows.map((row) => {
      const stats = statsMap.get(row.id) ?? {
        period_requests: 0,
        period_tokens: 0,
      };

      return {
        ...row,
        ...stats,
        usage: row.usage ?? null,
        reset_usage_at: row.reset_usage_at ?? null,
        last_used_at: row.last_used_at ?? null,
        used_by_windows: countOtherWindows(row.id, clientId),
        used_by_projects: getOtherWindowProjects(row.id, clientId),
      };
    });

    res.status(200).json({
      success: true,
      message: 'Accounts retrieved successfully',
      data: {
        accounts: accountsWithStatus,
        pagination: {
          total,
          page,
          limit,
          total_pages: Math.ceil(total / limit),
        },
      },
      meta: { timestamp: new Date().toISOString() },
    });

    // Fire-and-forget: refresh usage cho các account có provider hỗ trợ getUsage.
    // Kết quả sẽ được lưu vào DB → lần fetch tiếp theo sẽ có value sẵn.
    for (const row of rows) {
      const provider = providerRegistry.getProvider(row.provider_id);
      const hasGetUsage = !!provider?.getUsage;
      const shouldRefresh =
        hasGetUsage && accountRefreshService.shouldRefreshUsage(row);
      if (shouldRefresh) {
        accountRefreshService.refreshUsage(row.id).catch((err) => {
          logger.warn(
            `[getAccounts] fire-and-forget refreshUsage failed: account=${row.id} err=${err?.message}`,
          );
        });
      }
    }
  } catch (error) {
    logger.error('Error in getAccounts', error);
    sendError(res, 500, 'Internal server error', 'INTERNAL_ERROR');
  }
};

export const deleteAccount = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;

    if (!id) {
      sendError(res, 400, 'Account ID is required', 'INVALID_INPUT');
      return;
    }

    const account = await getAccountById(id);
    if (!account) {
      sendError(res, 404, 'Account not found', 'NOT_FOUND');
      return;
    }

    await removeAccount(id);
    // Invalidate provider cache so model lists reflect the removed account
    invalidateProviderCache();

    res.status(200).json({
      success: true,
      message: 'Account deleted successfully',
      data: { account_id: id },
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    logger.error('[DeleteAccount] Error deleting account:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: { code: 'INTERNAL_ERROR', details: error.message },
      meta: { timestamp: new Date().toISOString() },
    });
  }
};
