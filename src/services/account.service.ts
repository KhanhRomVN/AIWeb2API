/**
 * ------------------------------------------------------------------
 * Account Service
 * ------------------------------------------------------------------
 * Business logic cho tài khoản người dùng và background refresh service.
 * Layer trung gian giữa Controller và Repository.
 *
 * Main functions:
 * - getAccountById()                           : Lấy account theo ID
 * - getAccountByEmailAndProvider()             : Lấy account theo email và provider
 * - getAccountByIdOrEmailProvider()            : Lấy account theo ID hoặc email+provider
 * - getAccounts()                              : Lấy danh sách accounts với phân trang
 * - createAccount()                            : Thêm account mới
 * - updateAccount()                            : Cập nhật credential của account
 * - removeAccount()                            : Xóa account
 * - importAccounts()                           : Import hàng loạt accounts
 * - updateAccountCredentialAndLastRefresh()    : Cập nhật credential
 * - updateAccountUsageInfo()                   : Cập nhật usage và reset period
 * - refreshAccountToken()                      : Refresh token qua provider
 * - getAccountUsageFromProvider()              : Lấy usage từ provider
 * - AccountRefreshService                      : Background service tự động refresh tokens
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── Repositories ──
import {
  findAccountById,
  findAccountByEmailAndProvider,
  findAccountByIdOrEmailProvider,
  listAccounts,
  insertAccount,
  insertAccountsBatch,
  updateAccountCredential,
  updateAccountCredentialAndRefresh,
  updateAccountFields,
  updateAccountUsage,
  updateAccountUserDataDir as updateAccountUserDataDirRepo,
  deleteAccount as deleteAccountRow,
  findAccountsNeedingRefresh,
} from '../repositories/account.repository';

// ── Providers ──
import { providerRegistry } from '../provider/registry';

// ── Utils ──
import { createLogger } from '../utils/logger';

// ── Types ──
import type { AccountRow } from '../repositories/account.repository';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('AccountService');

// ─── Interfaces ─────────────────────────────────────────────────────────
export interface AccountInput {
  id?: string;
  provider_id: string;
  email: string;
  credential?: string;
  user_data_dir?: string | null;
  usage?: number | null;
  reset_usage_at?: string | null;
  auth_method?: string | null;
}

export interface ListAccountsOptions {
  page?: number;
  limit?: number;
  email?: string;
  provider_id?: string;
  sort_by?: string;
  order?: 'ASC' | 'DESC';
}

export interface ImportPreviewResult {
  accounts: Array<{
    email: string;
    provider_id: string;
    kind: 'new' | 'changed' | 'identical';
    incoming: AccountInput;
    existing: {
      id: string;
      email: string;
      provider_id: string;
      credential: string | null;
      usage: number | null;
      reset_usage_at: string | null;
    } | null;
  }>;
}

/**
 * Preview import — check từng account xem là new/changed/identical
 * mà KHÔNG insert gì vào DB. Dùng để hiển thị confirm UI.
 */
export async function previewImportAccounts(
  accounts: AccountInput[],
): Promise<ImportPreviewResult> {
  const result: ImportPreviewResult['accounts'] = [];
  for (let i = 0; i < accounts.length; i++) {
    const account = accounts[i];
    try {
      const existing = await findAccountByEmailAndProvider(
        account.email,
        account.provider_id,
      );

      if (!existing) {
        result.push({
          email: account.email,
          provider_id: account.provider_id,
          kind: 'new',
          incoming: account,
          existing: null,
        });
      } else {
        const normalize = (v: string | null | undefined) => {
          if (!v) return null;
          try {
            return JSON.stringify(JSON.parse(v));
          } catch {
            return v;
          }
        };
        const credChanged =
          normalize(existing.credential) !== normalize(account.credential);

        result.push({
          email: account.email,
          provider_id: account.provider_id,
          kind: credChanged ? 'changed' : 'identical',
          incoming: account,
          existing: {
            id: existing.id,
            email: existing.email,
            provider_id: existing.provider_id,
            credential: existing.credential ?? null,
            usage: existing.usage ?? null,
            reset_usage_at: existing.reset_usage_at ?? null,
          },
        });
      }
    } catch (err: any) {
      logger.error(
        `[previewImportAccounts] FAILED at [${i + 1}/${accounts.length}] email=${account.email} provider=${account.provider_id}`,
      );
      logger.error(`[previewImportAccounts] error message: ${err?.message}`);
      logger.error(`[previewImportAccounts] error stack: ${err?.stack}`);
      throw err;
    }
  }

  return { accounts: result };
}

export interface ImportAccountsResult {
  imported: number;
  skipped: number;
  duplicates: Array<{
    email: string;
    provider_id: string;
    /** Incoming account data từ file import */
    incoming: AccountInput;
    /** Account đang tồn tại trong DB */
    existing: {
      id: string;
      email: string;
      provider_id: string;
      credential: string | null;
      usage: number | null;
      reset_usage_at: string | null;
    };
  }>;
}

// ─── Service Functions ──────────────────────────────────────────────────

/**
 * Lấy account theo ID
 */
export async function getAccountById(
  accountId: string,
): Promise<AccountRow | undefined> {
  return (await findAccountById(accountId)) || undefined;
}

/**
 * Lấy account theo ID hoặc email+provider
 */
export async function getAccountByIdOrEmailProvider(
  id: string | undefined,
  email: string,
  providerId: string,
): Promise<AccountRow | undefined> {
  if (id) {
    return (
      (await findAccountByIdOrEmailProvider(id, email, providerId)) || undefined
    );
  }
  return (await findAccountByEmailAndProvider(email, providerId)) || undefined;
}

/**
 * Lấy danh sách accounts với phân trang
 */
export function getAccounts(options: ListAccountsOptions) {
  return listAccounts({
    page: options.page || 1,
    limit: options.limit || 10,
    email: options.email,
    provider_id: options.provider_id,
    sort_by: options.sort_by || 'email',
    order: options.order || 'ASC',
  });
}

/**
 * Thêm account mới
 */
export async function createAccount(
  accountData: AccountInput,
): Promise<string> {
  const id = accountData.id || require('crypto').randomUUID();
  await insertAccount({
    id,
    provider_id: accountData.provider_id,
    email: accountData.email,
    credential: accountData.credential || null,
    user_data_dir: accountData.user_data_dir || null,
    auth_method: accountData.auth_method || null,
  });
  return id;
}

/**
 * Cập nhật credential của account
 */
export function updateAccount(accountId: string, credential: string): void {
  updateAccountCredential(accountId, credential);
}

/**
 * Cập nhật các field có thể chỉnh sửa của account (email, credential, auth_method).
 * Trả về false nếu account không tồn tại.
 */
export async function updateAccountEditableFields(
  accountId: string,
  fields: {
    email?: string;
    credential?: string | null;
    auth_method?: string | null;
  },
): Promise<boolean> {
  const existing = await findAccountById(accountId);
  if (!existing) return false;
  await updateAccountFields(accountId, fields);
  return true;
}

export function updateAccountUserDataDir(
  accountId: string,
  userDataDir: string,
): void {
  updateAccountUserDataDirRepo(accountId, userDataDir);
}

/**
 * Xóa account
 */
export async function removeAccount(accountId: string): Promise<void> {
  await deleteAccountRow(accountId);
}

/**
 * Import hàng loạt accounts
 */
export async function importAccounts(
  accounts: AccountInput[],
): Promise<ImportAccountsResult> {
  const duplicates: ImportAccountsResult['duplicates'] = [];
  const toInsert: Array<{
    id: string;
    provider_id: string;
    email: string;
    credential: string;
  }> = [];

  for (const account of accounts) {
    const existing = await findAccountByEmailAndProvider(
      account.email,
      account.provider_id,
    );
    if (existing) {
      duplicates.push({
        email: account.email,
        provider_id: account.provider_id,
        incoming: account,
        existing: {
          id: existing.id,
          email: existing.email,
          provider_id: existing.provider_id,
          credential: existing.credential ?? null,
          usage: existing.usage ?? null,
          reset_usage_at: existing.reset_usage_at ?? null,
        },
      });
    } else {
      const id = account.id || require('crypto').randomUUID();
      toInsert.push({
        id,
        provider_id: account.provider_id,
        email: account.email,
        credential: account.credential || '',
      });
    }
  }

  if (toInsert.length > 0) {
    await insertAccountsBatch(toInsert);
  }

  return {
    imported: toInsert.length,
    skipped: duplicates.length,
    duplicates,
  };
}

/**
 * Override một account đã tồn tại bằng data từ import
 * (dùng khi user confirm giữ lại account trùng lặp)
 */
export async function overrideAccount(
  existingId: string,
  incoming: AccountInput,
): Promise<void> {
  const fields: Record<string, any> = {};
  if (incoming.credential !== undefined)
    fields.credential = incoming.credential;
  if (incoming.usage !== undefined) fields.usage = incoming.usage;
  if (incoming.reset_usage_at !== undefined)
    fields.reset_usage_at = incoming.reset_usage_at;
  if (Object.keys(fields).length > 0) {
    await updateAccountFields(existingId, fields);
  }
}

/**
 * Cập nhật credential
 */
export function updateAccountCredentialAndLastRefresh(
  accountId: string,
  credential: string,
): void {
  updateAccountCredentialAndRefresh(accountId, credential);
}

/**
 * Cập nhật usage và reset_usage_at
 */
export function updateAccountUsageInfo(
  accountId: string,
  usage: number,
  resetUsageAt: string | null,
): void {
  updateAccountUsage(accountId, usage, resetUsageAt);
}

/**
 * Refresh token qua provider
 */
export async function refreshAccountToken(
  providerId: string,
  refreshToken: string,
): Promise<{
  accessToken?: string;
  access_token?: string;
  refreshToken?: string;
  refresh_token?: string;
  expiresIn?: number;
  expires_in?: number;
} | null> {
  const provider = providerRegistry.getProvider(providerId);

  if (!provider?.refreshToken) {
    return null;
  }

  try {
    return await provider.refreshToken(refreshToken);
  } catch (error) {
    throw error;
  }
}

/**
 * Lấy usage từ provider
 */
export async function getAccountUsageFromProvider(
  providerId: string,
  credential: string,
): Promise<{ usage: number; resetUsageAt: string | null } | null> {
  const provider = providerRegistry.getProvider(providerId);
  if (!provider?.getUsage) {
    return null;
  }

  try {
    const result = await provider.getUsage(credential);
    return result;
  } catch (error: any) {
    throw error;
  }
}
