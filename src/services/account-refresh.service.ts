/**
 * ------------------------------------------------------------------
 * Account Refresh Service
 * ------------------------------------------------------------------
 * Background service tự động refresh token và cập nhật usage cho tài khoản.
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
import { findAccountsNeedingRefresh } from '../repositories/account.repository';
import type { AccountRow } from '../repositories/account.repository';
import {
  getAccountById,
  updateAccountCredentialAndLastRefresh,
  updateAccountUsageInfo,
  refreshAccountToken,
  getAccountUsageFromProvider,
} from './account.service';
import { providerRegistry } from '../provider/registry';
import { createLogger } from '../utils/logger';

const logger = createLogger('AccountRefreshService');

// ─── Account Refresh Background Service ────────────────────────────────

/**
 * Account Refresh Service Class
 * Tự động refresh token và cập nhật usage cho các tài khoản
 */
export class AccountRefreshService {
  private interval: NodeJS.Timeout | null = null;
  private readonly REFRESH_INTERVAL = 1 * 60 * 60 * 1000; // 1 hour
  private readonly AUTO_REFRESH_THRESHOLD = 24 * 60 * 60 * 1000; // 24 hours

  /**
   * Khởi động background service
   */
  start() {
    if (this.interval) return;
    setTimeout(() => this.checkAndRefresh(), 30000);
    this.interval = setInterval(
      () => this.checkAndRefresh(),
      this.REFRESH_INTERVAL,
    );
  }

  /**
   * Kiểm tra và refresh token cho tất cả accounts
   */
  async checkAndRefresh() {
    const accounts = await findAccountsNeedingRefresh(
      this.AUTO_REFRESH_THRESHOLD,
    );
    for (const account of accounts) {
      try {
        let credential: any;
        try {
          credential = JSON.parse(account.credential || '{}');
        } catch (e) {
          credential = { accessToken: account.credential };
        }

        if (!credential) {
          continue;
        }

        const refreshToken =
          credential.refreshToken || credential.refresh_token;

        // Check if token needs refresh
        if (refreshToken) {
          try {
            const newTokens = await refreshAccountToken(
              account.provider_id,
              refreshToken,
            );

            if (newTokens) {
              const updatedCredential = {
                ...credential,
                accessToken:
                  newTokens.accessToken ||
                  newTokens.access_token ||
                  credential.accessToken,
                refreshToken:
                  newTokens.refreshToken ||
                  newTokens.refresh_token ||
                  refreshToken,
                expiresIn:
                  newTokens.expiresIn ||
                  newTokens.expires_in ||
                  credential.expiresIn,
              };

              updateAccountCredentialAndLastRefresh(
                account.id,
                JSON.stringify(updatedCredential),
              );
              credential = updatedCredential;
            }
          } catch (err: any) {
            logger.error(
              `Token refresh failed — ${account.email}: ${err.message}`,
            );
          }
        }

        // Refresh usage only when reset period has elapsed AND provider supports getUsage
        const provider = providerRegistry.getProvider(account.provider_id);
        if (provider?.getUsage && this.shouldRefreshUsage(account)) {
          await this.refreshUsage(account.id);
        }
      } catch (e: any) {
        logger.error(`Error processing account ${account.id}: ${e.message}`);
      }
    }
  }

  /**
   * Kiểm tra xem account có cần refresh usage dựa trên reset_usage_at không.
   * - Nếu usage là null (chưa bao giờ fetch) → cần refresh ngay.
   * - Nếu reset_usage_at là ngày trong quá khứ → cần refresh.
   * - Nếu không có reset_usage_at và đã có usage → không refresh tự động.
   */
  shouldRefreshUsage(account: AccountRow): boolean {
    // Chưa bao giờ fetch usage → fetch ngay
    if (account.usage == null) {
      return true;
    }

    const resetAt = account.reset_usage_at;
    if (!resetAt) {
      // usage đã có nhưng không có reset_usage_at → provider chưa trả về resetAt
      // (ví dụ: code cũ chạy trước khi implement resetAt) → refresh để lấy lại
      return true;
    }
    try {
      const resetDate = new Date(resetAt);
      const shouldRefresh = resetDate.getTime() <= Date.now();
      return shouldRefresh;
    } catch {
      return false;
    }
  }

  /**
   * Cập nhật usage cho một account
   */
  async refreshUsage(accountId: string) {
    const account = await getAccountById(accountId);
    if (!account) return;
    try {
      let credential: any;
      try {
        credential = JSON.parse(account.credential || '{}');
      } catch (e) {
        credential = { accessToken: account.credential };
      }

      const usageInfo = await getAccountUsageFromProvider(
        account.provider_id,
        JSON.stringify(credential),
      );

      if (usageInfo) {
        // Sanity check trước khi ghi DB
        const safeUsage =
          typeof usageInfo.usage === 'number' && isFinite(usageInfo.usage)
            ? usageInfo.usage
            : 0;
        const safeResetAt =
          typeof usageInfo.resetUsageAt === 'string' ||
          usageInfo.resetUsageAt === null
            ? usageInfo.resetUsageAt
            : null;
        updateAccountUsageInfo(account.id, safeUsage, safeResetAt);
      } else {
        logger.warn(
          `refreshUsage: getUsage returned null/undefined — account=${accountId} provider=${account.provider_id}`,
        );
      }
    } catch (err: any) {}
  }
}

// ─── Singleton Instance ─────────────────────────────────────────────────
export const accountRefreshService = new AccountRefreshService();
