/**
 * ------------------------------------------------------------------
 * Account Token Controller
 * ------------------------------------------------------------------
 * Refresh token của tài khoản qua provider.
 *
 * Main functions:
 * - refreshAccountToken()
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
} from '../../services/account.service';
import {
  updateAccountCredential,
} from '../../repositories/account.repository';
import {
  providerRegistry,
} from '../../provider/registry';
import {
  invalidateProviderCache,
} from '../../services/provider.service';
import {
  createLogger,
} from '../../utils/logger';

const logger = createLogger('AccountTokenController');

/**
 * Merge refreshResult vào credential JSON hiện tại của account.
 * Giữ nguyên các field cũ (clientId, region, authMethod...) và chỉ
 * overwrite accessToken, refreshToken, và optional client mới nếu có.
 */
function buildUpdatedCredential(
  currentCredential: string,
  refreshResult: any,
): string {
  let base: Record<string, unknown> = {};
  try {
    base = JSON.parse(currentCredential) as Record<string, unknown>;
  } catch {
    // credential là plain string (access token cũ) - wrap lại
    base = { accessToken: currentCredential };
  }

  base.accessToken = refreshResult.accessToken;
  base.refreshToken = refreshResult.refreshToken || base.refreshToken;

  if (refreshResult.expiresIn !== undefined) {
    base.expiresIn = refreshResult.expiresIn;
  }

  // Nếu provider re-register client mới (OIDC path)
  if (refreshResult._newClientId) {
    base.clientId = refreshResult._newClientId;
    base.clientSecret = refreshResult._newClientSecret;
    base.clientSecretExpiresAt = refreshResult._newClientSecretExpiresAt;
  }

  return JSON.stringify(base);
}

// ─── Handlers ───────────────────────────────────────────────────────────

export const refreshAccountToken = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;
    const { provider_id } = req.body;

    if (!id || !provider_id) {
      sendError(res, 400, 'Account ID and provider_id are required', 'INVALID_INPUT');
      return;
    }

    const account = await getAccountById(id);
    if (!account) {
      sendError(res, 404, 'Account not found', 'NOT_FOUND');
      return;
    }

    // Get provider and check if it supports token refresh
    const provider = providerRegistry.getProvider(provider_id);
    if (!provider?.refreshToken) {
      sendError(res, 400, 'Provider does not support token refresh', 'UNSUPPORTED_PROVIDER');
      return;
    }

    if (!account.credential) {
      sendError(res, 400, 'Account has no credential to refresh', 'NO_CREDENTIAL');
      return;
    }

    // Call provider refreshToken with current credential
    const refreshResult = await provider.refreshToken(account.credential);

    if (!refreshResult) {
      sendError(res, 500, 'Token refresh failed (network error or unsupported)', 'REFRESH_FAILED');
      return;
    }

    if ((refreshResult as any).error === 'unrecoverable_refresh_error') {
      res.status(401).json({
        success: false,
        message:
          'Refresh token has expired or been revoked. Re-authentication required.',
        error: { code: 'TOKEN_EXPIRED', details: (refreshResult as any).code },
        meta: { timestamp: new Date().toISOString() },
      });
      return;
    }

    if (!(refreshResult as any).accessToken) {
      sendError(res, 500, 'Token refresh returned no access token', 'REFRESH_FAILED');
      return;
    }

    // Build updated credential with new tokens
    const updatedCredential = buildUpdatedCredential(
      account.credential,
      refreshResult,
    );

    // Update account credential
    updateAccountCredential(id, updatedCredential);
    // Invalidate provider cache so model list is refreshed with the new token
    invalidateProviderCache();

    res.status(200).json({
      success: true,
      message: 'Token refreshed successfully',
      data: { account_id: id, email: account.email },
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error: any) {
    logger.error('[RefreshToken] Error refreshing token:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to refresh token',
      error: { code: 'INTERNAL_ERROR', details: error.message },
      meta: { timestamp: new Date().toISOString() },
    });
  }
};
