/**
 * ------------------------------------------------------------------
 * Decision Controller
 * ------------------------------------------------------------------
 * Route riêng cho decision model (Jev và các model cùng loại) — không đi qua chat route:
 * request là { state, questions }, response là answers có kiểu + xác suất,
 * không streaming. Decision model có thể do nhiều provider cung cấp, nên
 * controller dispatch theo `providerId` thay vì gắn cứng một provider.
 *
 * Main functions:
 * - evaluate()   : POST /v1/decision/evaluate (providerId + accountId trong body)
 *                  POST /v1/decision/accounts/:accountId/evaluate
 * - getPresets() : GET  /v1/decision/presets
 * - getModels()  : GET  /v1/decision/models
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import { Request, Response } from 'express';

// ── Types ──
import type { Provider } from '../../domain';

// ── Services / Repositories ──
import { getAccountById } from '../../services/account.service';
import { recordError, recordRequest } from '../../services/metrics.service';
import { getAllProviders, isProviderEnabled } from '../../services/provider.service';
import { updateAccountLastUsed } from '../../repositories/account.repository';

// ── Providers ──
import { providerRegistry } from '../../provider/registry';
import {
  DecisionProvider,
  DecisionRequest,
  getAliasNames,
  getBuiltinModels,
  getPresets as getDecisionPresets,
  validateRequest,
} from '../../provider/_shared/decision';

// ── Utils ──
import { createLogger } from '../../utils/logger';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('DecisionController');

// ─── Helpers ────────────────────────────────────────────────────────────

const fail = (
  res: Response,
  status: number,
  code: string,
  message: string,
): void => {
  res.status(status).json({
    success: false,
    message,
    error: { code },
    meta: { timestamp: new Date().toISOString() },
  });
};

/** Lỗi provider mang `statusCode` (ProviderHttpError); 529 của upstream đổi thành 503. */
const toHttpStatus = (err: any): number => {
  const status = err?.statusCode;
  if (status === 529) return 503;
  return typeof status === 'number' && status >= 400 && status <= 599
    ? status
    : 500;
};

// ─── POST /v1/decision/evaluate ──────────────────────────────────────────────

export const evaluate = async (req: Request, res: Response): Promise<void> => {
  try {
    const accountId = req.params.accountId || req.body?.accountId;
    const { providerId, state, questions, modelId, model } = req.body ?? {};

    if (!providerId || typeof providerId !== 'string') {
      fail(res, 400, 'BAD_REQUEST', 'Missing providerId.');
      return;
    }

    const provider = providerRegistry.getProvider(providerId) as
      | (Provider & Partial<DecisionProvider>)
      | undefined;
    if (!provider || typeof provider.evaluate !== 'function') {
      fail(
        res,
        400,
        'PROVIDER_NOT_SUPPORTED',
        `Provider '${providerId}' does not provide a decision model.`,
      );
      return;
    }

    const providers = await getAllProviders();
    const providerConfig = providers.find(
      (p) => p.provider_id.toLowerCase() === providerId.toLowerCase(),
    );
    const rawAuthMethod = (providerConfig as any)?.auth_method;
    const noAuthRequired =
      providerConfig !== undefined &&
      Array.isArray(rawAuthMethod) &&
      rawAuthMethod.filter((m: any) => typeof m === 'string' && m.length > 0)
        .length === 0;

    if (!accountId && !noAuthRequired) {
      fail(res, 400, 'BAD_REQUEST', 'Missing accountId. Provide it in params or body.');
      return;
    }

    let account: { id: string; provider_id: string; credential: string };
    if (accountId) {
      const dbAccount = await getAccountById(accountId);
      if (!dbAccount) {
        fail(res, 404, 'NOT_FOUND', `Account not found with id: ${accountId}`);
        return;
      }
      if (dbAccount.provider_id.toLowerCase() !== providerId.toLowerCase()) {
        fail(
          res,
          400,
          'BAD_REQUEST',
          `Account Conflict: account belongs to provider '${dbAccount.provider_id}', but providerId is '${providerId}'.`,
        );
        return;
      }
      account = { ...dbAccount, credential: dbAccount.credential ?? '' };
    } else {
      account = { id: `anon-${providerId}`, provider_id: providerId, credential: '' };
    }

    if (!noAuthRequired && account.credential.trim() === '') {
      fail(res, 400, 'MISSING_CREDENTIAL', 'Account credential is missing or empty');
      return;
    }
    if (!(await isProviderEnabled(account.provider_id))) {
      fail(res, 403, 'PROVIDER_DISABLED', `Provider ${account.provider_id} is disabled`);
      return;
    }

    const request: DecisionRequest = { state, questions, model: modelId || model };
    const invalid = validateRequest(request);
    if (invalid) {
      fail(res, 400, 'BAD_REQUEST', invalid);
      return;
    }

    const modelName = request.model || 'default';
    recordRequest(account.provider_id, modelName);
    if (accountId) {
      try {
        await updateAccountLastUsed(account.id);
      } catch (e: any) {
        logger.warn(`Failed to update last_used_at for account ${account.id}:`, e?.message || e);
      }
    }

    try {
      const result = await provider.evaluate(account.credential, request);
      res.status(200).json({
        success: true,
        data: result,
        meta: {
          accountId: account.id,
          providerId: account.provider_id,
          modelId: result.model,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err: any) {
      recordError(account.id, account.provider_id, modelName, err?.message || String(err));
      logger.error(
        `[Evaluate Error] provider_id=${account.provider_id} account_id=${account.id} model_id=${modelName} kind=${err?.kind || 'unknown'} error=${err?.message}`,
      );
      fail(
        res,
        toHttpStatus(err),
        String(err?.kind || 'internal_error').toUpperCase(),
        err?.message || 'Internal server error',
      );
    }
  } catch (error: any) {
    logger.error('Error in decision evaluate', error);
    if (!res.headersSent) {
      fail(res, 500, 'INTERNAL_ERROR', 'Internal server error');
    }
  }
};

// ─── GET /v1/decision/presets ────────────────────────────────────────────────

export const getPresets = (_req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    data: getDecisionPresets(),
    meta: { timestamp: new Date().toISOString() },
  });
};

// ─── GET /v1/decision/models ─────────────────────────────────────────────────

export const getModels = (_req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    data: { models: getBuiltinModels(), aliases: getAliasNames() },
    meta: { timestamp: new Date().toISOString() },
  });
};