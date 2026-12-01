/**
 * ------------------------------------------------------------------
 * ChatGPT MCP Provider
 * ------------------------------------------------------------------
 * Provider điều khiển ChatGPT web qua CDP/DOM. Khác các provider khác:
 * tool call không nằm trong response, mà ChatGPT gọi ngược vào MCP gateway
 * của AIWeb2API qua ngrok Tunnel.
 *
 * Main features:
 * - login()          : Đăng nhập chatgpt.com qua CDP, lưu profile
 * - handleMessage()  : Chat mới / tiếp tục chat, stream response từ DOM
 * - getModels()      : Chỉ có `chatgpt-default`
 * - disconnect()     : Đóng browser của các account
 *
 * Credential format:
 * - Không dùng cookie; session nằm trong `user_data_dir` của account
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── Types ──
import { Provider, SendMessageOptions } from '../../domain';

// ── Repositories ──
import {
  findAccountById,
  updateAccountLastUsed,
} from '../../repositories/account.repository';

// ── Services ──
import { loginService } from '../../services/login.service';
import {
  startChatgptMcpSession,
  openChatgptMcpBrowser,
} from './chatgpt-mcp.session';

// ── Utils ──
import { createLogger } from '../../utils/logger';
import { DEFAULT_PROVIDER_CONFIG } from '../_shared/default-provider-config';

// ── ChatgptMcp Imports ──
import {
  ensureSession,
  closeSession,
  sendAndStream,
  getRememberedSession,
  isSessionAlive,
} from './chatgpt-mcp.browser';
import {
  PROVIDER_ID,
  PROVIDER_NAME,
  PROVIDER_DESCRIPTION,
  PROVIDER_COLOR,
  IS_ENABLED,
  WEBSITE_URL,
  AUTH_METHOD,
  CONNECTION_TYPE,
  CAN_REGENERATE,
  MAX_INPUT_TOKEN,
  PLATFORM,
  MODELS,
  LOGIN_URL,
  USER_CONTENT_TAG_REGEX,
} from './chatgpt-mcp.constant';
import { ChatgptMcpLoginResult } from './chatgpt-mcp.types';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('ChatgptMcpProvider');

const activeAccountIds = new Set<string>();

// ─── Provider Class ────────────────────────────────────────────────────

export class ChatgptMcpProvider implements Provider {
  name = PROVIDER_ID;

  mcpSession = {
    start: startChatgptMcpSession,
    isAlive: isSessionAlive,
    open: openChatgptMcpBrowser,
  };

  // ─── Provider Configuration ────────────────────────────────────────
  static config = {
    ...DEFAULT_PROVIDER_CONFIG,
    provider_id: PROVIDER_ID,
    provider_name: PROVIDER_NAME,
    description: PROVIDER_DESCRIPTION,
    color: PROVIDER_COLOR,
    is_enabled: IS_ENABLED,
    website_url: WEBSITE_URL,
    auth_method: AUTH_METHOD,
    connection_type: CONNECTION_TYPE,
    can_regenerate: CAN_REGENERATE,
    platform: PLATFORM,
    models: MODELS,
    max_input_token: MAX_INPUT_TOKEN,
  };

  // ─── Models ─────────────────────────────────────────────────────────

  async getModels(_credential: string, _accountId?: string): Promise<any[]> {
    return [...MODELS];
  }

  // ─── Profile ────────────────────────────────────────────────────────

  async getUserProfile(_credential: string): Promise<{ email: string | null }> {
    return { email: null };
  }

  // ─── Handle Message ─────────────────────────────────────────────────

  async handleMessage(options: SendMessageOptions): Promise<void> {
    const {
      messages,
      accountId,
      conversationId,
      onContent,
      onMetadata,
      onDone,
      onError,
      onSessionCreated,
    } = options;

    if (!accountId) {
      onError(new Error('ChatGPT MCP requires accountId'));
      return;
    }

    const account: any = await findAccountById(accountId);
    // ASSUMED: bản ghi account có cột `user_data_dir` (xem updateAccountUserDataDir trong account.repository)
    const userDataDir: string | undefined = account?.user_data_dir;
    if (!userDataDir) {
      onError(
        new Error(
          'ChatGPT MCP account has no browser profile. Please login via POST /v1/accounts/login/chatgpt-mcp',
        ),
      );
      return;
    }

    if (activeAccountIds.has(accountId)) {
      onError(new Error('ChatGPT MCP account is busy with another request'));
      return;
    }
    activeAccountIds.add(accountId);

    try {
      await updateAccountLastUsed(accountId);

      const isNewChat = !conversationId || conversationId.trim() === '';
      let prompt = messages[messages.length - 1].content;

      if (!isNewChat) {
        const match = prompt.match(USER_CONTENT_TAG_REGEX);
        if (match && match[1]) prompt = match[1].trim();
      }

      const cdp = await ensureSession(
        getRememberedSession(accountId) ?? { accountId, userDataDir },
      );

      await sendAndStream(cdp, {
        prompt,
        conversationId: isNewChat ? undefined : conversationId,
        onContent,
        onSessionCreated,
        onToolEvent: (event) => onMetadata?.({ mcp_tool_event: event }),
      });

      onDone();
    } catch (err: any) {
      logger.error('[ChatgptMcp] Error sending message:', err);
      onError(err);
    } finally {
      activeAccountIds.delete(accountId);
    }
  }

  // ─── Login ──────────────────────────────────────────────────────────

  async login(): Promise<ChatgptMcpLoginResult> {
    try {
      const result = await loginService.captureBrowserProfileViaCDP(
        PROVIDER_ID,
        LOGIN_URL,
        'chatgpt-default',
      );
      return { user_data_dir: result.user_data_dir };
    } catch (error: any) {
      logger.error('[ChatgptMcp] Login failed:', error);
      throw new Error(`ChatGPT MCP login failed: ${error.message}`);
    }
  }

  // ─── Disconnect ─────────────────────────────────────────────────────

  async disconnect(): Promise<void> {
    await Promise.all(Array.from(activeAccountIds).map((id) => closeSession(id)));
  }
}

export default new ChatgptMcpProvider();