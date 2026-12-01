/**
 * ------------------------------------------------------------------
 * ChatGPT MCP Session Service
 * ------------------------------------------------------------------
 * Khi người dùng chọn 1 profile làm account ChatGPT MCP: upsert account,
 * mở browser load profile + CDP, và đảm bảo tunnel đang chạy.
 *
 * Main functions:
 * - startChatgptMcpSession() : Tạo/lấy account, mở browser, mở tunnel
 * - openChatgptMcpBrowser()  : Mở lại browser của account đã có
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';

// ── Repositories ──
import {
  findAccountByEmailAndProvider,
  insertAccount,
  updateAccountUserDataDir,
} from '../../repositories/account.repository';

// ── Infra ──
import {
  resolveProfileUserDataDir,
  detectProfileDirectory,
} from '../../infra/browser/profile-context';
import { browserInstanceManager } from '../../infra/browser/browser-instance-manager';

// ── Providers ──
import {
  ensureSession,
  rememberSession,
  getRememberedSession,
} from './chatgpt-mcp.browser';
import { PROVIDER_ID } from './chatgpt-mcp.constant';

// ── Services ──
import { ensureTunnel, TunnelStatus } from '../../services/tunnel.service';

// ── Utils ──
import { createLogger } from '../../utils/logger';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('ChatgptMcpSession');

const PLACEHOLDER_CREDENTIAL = 'browser-profile';

// ─── Types ──────────────────────────────────────────────────────────────

export interface StartChatgptMcpSessionInput {
  email: string;
  profileFolder?: string;
  projectId?: string;
}

export interface StartChatgptMcpSessionResult {
  accountId: string;
  email: string;
  userDataDir: string;
  browser: { ok: boolean; error?: string };
  tunnel: { ok: boolean; error?: string; status?: TunnelStatus };
}

// ─── Functions ──────────────────────────────────────────────────────────

const errMsg = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

export const startChatgptMcpSession = async (
  input: StartChatgptMcpSessionInput,
): Promise<StartChatgptMcpSessionResult> => {
  const { email, profileFolder, projectId } = input;

  const resolved = await resolveProfileUserDataDir(profileFolder);
  if (resolved.error) {
    throw new Error(resolved.error);
  }

  const userDataDir =
    resolved.dir ??
    browserInstanceManager.getProfilePath(
      PROVIDER_ID,
      path.basename(email.replace(/[^\w.@-]/g, '_')),
    );

  let account = await findAccountByEmailAndProvider(email, PROVIDER_ID, null);
  let accountId: string;
  if (account) {
    accountId = account.id;
    await updateAccountUserDataDir(accountId, userDataDir);
  } else {
    accountId = uuidv4();
    await insertAccount({
      id: accountId,
      provider_id: PROVIDER_ID,
      email,
      credential: PLACEHOLDER_CREDENTIAL,
      user_data_dir: userDataDir,
      auth_method: null,
    });
  }

  const session = {
    accountId,
    userDataDir,
    profileDirectory: resolved.profileDirectory,
  };
  rememberSession(session);

  const [browserResult, tunnelResult] = await Promise.allSettled([
    ensureSession(session),
    ensureTunnel(projectId),
  ]);

  const browser =
    browserResult.status === 'fulfilled'
      ? { ok: true }
      : { ok: false, error: errMsg(browserResult.reason) };
  const tunnel =
    tunnelResult.status === 'fulfilled'
      ? { ok: true, status: tunnelResult.value }
      : { ok: false, error: errMsg(tunnelResult.reason) };

  if (!browser.ok) logger.error(`[Session] browser failed: ${browser.error}`);
  if (!tunnel.ok) logger.error(`[Session] tunnel failed: ${tunnel.error}`);

  return { accountId, email, userDataDir, browser, tunnel };
};

export const openChatgptMcpBrowser = async (account: {
  id: string;
  user_data_dir: string;
}): Promise<void> => {
  const session = getRememberedSession(account.id) ?? {
    accountId: account.id,
    userDataDir: account.user_data_dir,
    profileDirectory: detectProfileDirectory(account.user_data_dir),
  };
  await ensureSession(session);
};