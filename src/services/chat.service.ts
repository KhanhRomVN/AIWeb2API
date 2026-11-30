/**
 * ------------------------------------------------------------------
 * Chat Service
 * ------------------------------------------------------------------
 * Service core orchestration: gửi tin nhắn qua provider,
 * ghi nhận metrics, quản lý conversation lock, session store,
 * và request queue cho CLI proxy endpoints.
 *
 * Main functions:
 * - sendMessage()               : Gửi tin nhắn qua provider và xử lý response
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── Types ─
import type { SendMessageOptions } from '../domain';

// ── Providers ──
import { providerRegistry } from '../provider/registry';
import { isProviderEnabled } from './provider.service';

// ── Metrics ──
import { recordChatMetrics, recordError } from './metrics.service';

// ── Repositories ──
import {
  updateAccountCredential,
  updateAccountLastUsed,
} from '../repositories/account.repository';

// ── Utils ──
import { createLogger } from '../utils/logger';

// ── Services ──
import {
  waitForProviderCooldown,
  markProviderRequestFinished,
} from './cooldown.service';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('ChatService');

// ─── Main Function ─────────────────────────────────────────────────────

export const sendMessage = async (
  options: SendMessageOptions,
): Promise<void> => {
  const {
    provider_id,
    messages,
    onContent,
    onDone,
    onSessionCreated,
    accountId,
  } = options;

  if (!(await isProviderEnabled(provider_id))) {
    const error = new Error(`Provider ${provider_id} is disabled`);
    recordError(
      accountId,
      provider_id,
      options.model || 'unknown',
      error.message,
    );
    throw error;
  }

  const provider = providerRegistry.getProvider(provider_id);
  if (!provider) {
    const error = new Error(
      `Provider ${provider_id} not supported for sending messages`,
    );
    recordError(
      accountId,
      provider_id,
      options.model || 'unknown',
      error.message,
    );
    throw error;
  }

  let accumulatedAssistantContent = '';

  const wrappedOptions: SendMessageOptions = {
    ...options,
    onContent: (content: string) => {
      accumulatedAssistantContent += content;
      if (onContent) onContent(content);
    },
    onSessionCreated: (sessionId: string) => {
      if (onSessionCreated) onSessionCreated(sessionId);
    },
    onDone: () => {
      markProviderRequestFinished(accountId || provider_id, provider_id);
      if (!accumulatedAssistantContent) {
        logger.warn(
          `[sendMessage] Provider ${provider_id} completed with empty content`,
        );
      }

      recordChatMetrics(
        accountId,
        provider_id,
        options.model || 'unknown',
        messages,
        accumulatedAssistantContent,
      );

      if (onDone) onDone();
    },
    // Nếu caller không tự cung cấp hook, mặc định persist credential mới
    // (do provider rotate, ví dụ DeepSeek check_device) vào DB qua accountId.
    onCredentialRotated:
      options.onCredentialRotated ||
      (accountId
        ? (newCredential: string) => {
            // Fire-and-forget: không block stream nếu persist chậm.
            updateAccountCredential(accountId, newCredential)
              .then(() => {})
              .catch((persistErr: any) => {
                logger.warn(
                  `[sendMessage] Failed to persist rotated credential for account ${accountId}:`,
                  persistErr?.message || persistErr,
                );
              });
          }
        : undefined),
  };

  // Ghi nhận thời điểm account được dùng (trước khi dispatch thực tế).
  if (accountId) {
    try {
      await updateAccountLastUsed(accountId);
    } catch (lastUsedErr: any) {
      logger.warn(
        `[sendMessage] Failed to update last_used_at for account ${accountId}:`,
        lastUsedErr?.message || lastUsedErr,
      );
    }
  }

  // Áp dụng cooldown delay nếu cần thiết (theo accountId để granular control)
  const cooldownKey = accountId || provider_id;
  await waitForProviderCooldown(cooldownKey, provider_id);

  try {
    return await provider.handleMessage(wrappedOptions);
  } catch (error) {
    markProviderRequestFinished(cooldownKey, provider_id);
    const errorMessage = error instanceof Error ? error.message : String(error);
    recordError(
      accountId,
      provider_id,
      options.model || 'unknown',
      errorMessage,
    );
    throw error;
  }
};
