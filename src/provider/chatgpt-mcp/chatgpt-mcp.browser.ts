/**
 * ------------------------------------------------------------------
 * ChatGPT MCP Browser Driver
 * ------------------------------------------------------------------
 * Điều khiển ChatGPT web qua CDP: mở chat mới, dán message vào composer,
 * gửi, và đọc response bằng polling DOM.
 *
 * Main functions:
 * - ensureSession()      : Mở browser (profile) cho account nếu chưa chạy
 * - isSessionAlive()     : Kiểm tra session còn sống
 * - closeSession()       : Đóng browser của account
 * - sendAndStream()      : Gửi prompt và stream response về callback
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── Infra ──
import { CDPService, createCDPService } from '../../infra/browser/cdp.service';

// ── Services ──
import {
  McpToolEvent,
  subscribeToolEvents,
} from '../../services/mcp-gateway.service';

// ── Utils ──
import { createLogger } from '../../utils/logger';

// ── ChatgptMcp Imports (SSE) ──
import { createSseParser } from './chatgpt-mcp.sse';

// ── ChatgptMcp Imports ──
import {
  BASE_URL,
  CONVERSATION_PATH_REGEX,
  NEW_CHAT_LABELS,
  PROVIDER_ID,
  SELECTORS,
  SEND_LABELS,
  STOP_LABELS,
  TIMING,
} from './chatgpt-mcp.constant';
import { ChatgptMcpSession } from './chatgpt-mcp.types';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('ChatgptMcpBrowser');

const sessions = new Map<string, CDPService>();
const remembered = new Map<string, ChatgptMcpSession>();

export const rememberSession = (session: ChatgptMcpSession): void => {
  remembered.set(session.accountId, session);
};

export const getRememberedSession = (
  accountId: string,
): ChatgptMcpSession | undefined => remembered.get(accountId);

// ─── Helpers ────────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const js = (v: unknown) => JSON.stringify(v);

const waitFor = async (
  cdp: CDPService,
  expression: string,
  timeoutMs: number,
): Promise<boolean> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await cdp.evaluate(expression)) === true) return true;
    await sleep(TIMING.POLL_INTERVAL_MS);
  }
  return false;
};

const findButtonExpr = (
  labels: readonly string[],
  extraSelector?: string,
) => `(() => {
  const labels = ${js(labels)};
  const match = (b) => {
    const t = ((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '')).trim().toLowerCase();
    return labels.some((l) => t.includes(l));
  };
  const extra = ${js(extraSelector ?? '')};
  const byExtra = extra ? document.querySelector(extra) : null;
  if (byExtra) return byExtra;
  return Array.from(document.querySelectorAll('button, a')).find(match) || null;
})()`;

// ─── Session ────────────────────────────────────────────────────────────

export const isSessionAlive = async (accountId: string): Promise<boolean> => {
  const cdp = sessions.get(accountId);
  if (!cdp) return false;
  return cdp.ensureConnection();
};

export const ensureSession = async (
  session: ChatgptMcpSession,
): Promise<CDPService> => {
  const existing = sessions.get(session.accountId);
  // Debug log - có thể xóa sau khi fix
  console.log(
    `[DEBUG][McpEnsure] accountId=${session.accountId} userDataDir=${session.userDataDir} profileDirectory=${session.profileDirectory ?? 'UNDEFINED'} hasExisting=${!!existing}`,
  );
  if (existing && (await existing.ensureConnection())) {
    console.log('[DEBUG][McpEnsure] reuse existing CDP connection');
    return existing;
  }

  const cdp = createCDPService(`${PROVIDER_ID}-${session.accountId}`);
  cdp.on('browser-exit', () => {
    if (sessions.get(session.accountId) === cdp)
      sessions.delete(session.accountId);
  });

  const launched = await cdp.launchBrowser(
    BASE_URL,
    session.userDataDir,
    undefined,
    session.profileDirectory,
  );
  if (!launched) throw new Error('Failed to launch browser for ChatGPT MCP');

  sessions.set(session.accountId, cdp);
  await sleep(TIMING.BROWSER_BOOT_MS);
  return cdp;
};

export const closeSession = async (accountId: string): Promise<void> => {
  const cdp = sessions.get(accountId);
  if (!cdp) return;
  sessions.delete(accountId);
  await cdp.close();
};

// ─── Navigation ─────────────────────────────────────────────────────────

const waitComposer = (cdp: CDPService, timeoutMs: number) =>
  waitFor(
    cdp,
    `!!document.querySelector(${js(SELECTORS.COMPOSER)})`,
    timeoutMs,
  );

const openNewChat = async (cdp: CDPService): Promise<void> => {
  const clicked = await cdp.evaluate(
    `(() => { const el = ${findButtonExpr(NEW_CHAT_LABELS)}; if (!el) return false; el.click(); return true; })()`,
  );
  if (clicked !== true) {
    await cdp.send('Page.navigate', { url: BASE_URL });
  }
  await sleep(TIMING.AFTER_NEW_CHAT_MS);
  if (!(await waitComposer(cdp, TIMING.PAGE_READY_TIMEOUT_MS))) {
    throw new Error('ChatGPT composer not found (not logged in or UI changed)');
  }
};

const openConversation = async (
  cdp: CDPService,
  conversationId: string,
): Promise<void> => {
  const current = (await cdp.evaluate('location.pathname')) as string | null;
  if (!current || !current.includes(conversationId)) {
    await cdp.send('Page.navigate', { url: `${BASE_URL}/c/${conversationId}` });
    await sleep(TIMING.AFTER_NEW_CHAT_MS);
  }
  if (!(await waitComposer(cdp, TIMING.PAGE_READY_TIMEOUT_MS))) {
    throw new Error('ChatGPT composer not found (not logged in or UI changed)');
  }
};

// ─── Compose & Send ─────────────────────────────────────────────────────

const typePrompt = async (cdp: CDPService, prompt: string): Promise<void> => {
  await cdp.evaluate(
    `(() => { const el = document.querySelector(${js(SELECTORS.COMPOSER)}); if (!el) return false; el.focus(); document.execCommand('selectAll'); document.execCommand('delete'); return true; })()`,
  );
  await cdp.send('Input.insertText', { text: prompt });
};

const clickSend = async (cdp: CDPService): Promise<void> => {
  const ready = await waitFor(
    cdp,
    `(() => { const el = ${findButtonExpr(SEND_LABELS, SELECTORS.SEND_BUTTON)}; return !!el && !el.disabled; })()`,
    TIMING.ELEMENT_WAIT_TIMEOUT_MS,
  );
  if (!ready) throw new Error('ChatGPT send button not available');
  await cdp.evaluate(
    `(() => { const el = ${findButtonExpr(SEND_LABELS, SELECTORS.SEND_BUTTON)}; if (!el) return false; el.click(); return true; })()`,
  );
};

// ─── Read Response ──────────────────────────────────────────────────────

const countAssistantExpr = `document.querySelectorAll(${js(SELECTORS.ASSISTANT_MESSAGE)}).length`;

const lastAssistantTextExpr = `(() => { const n = document.querySelectorAll(${js(SELECTORS.ASSISTANT_MESSAGE)}); return n.length ? n[n.length - 1].innerText : ''; })()`;

const isGeneratingExpr = `!!(${findButtonExpr(STOP_LABELS, SELECTORS.STOP_BUTTON)})`;

export interface SendAndStreamOptions {
  prompt: string;
  conversationId?: string;
  onContent: (chunk: string) => void;
  onSessionCreated?: (conversationId: string) => void;
  onToolEvent?: (event: McpToolEvent) => void;
}

const SSE_URL_PART = '/backend-api/f/conversation';

export const sendAndStream = async (
  cdp: CDPService,
  options: SendAndStreamOptions,
): Promise<void> => {
  const { prompt, conversationId, onContent, onSessionCreated, onToolEvent } =
    options;

  if (conversationId) await openConversation(cdp, conversationId);
  else await openNewChat(cdp);

  const baseCount = ((await cdp.evaluate(countAssistantExpr)) as number) ?? 0;

  let emitted = '';
  let lastChangeAt = Date.now();
  let sseActive = false;
  let toolCallsSeen = 0;
  let toolCallsOpen = 0;

  let sessionReported = !!conversationId;
  const reportSession = (id: string): void => {
    if (sessionReported) return;
    sessionReported = true;
    onSessionCreated?.(id);
  };

  const sseParser = createSseParser((chunk) => {
    sseActive = true;
    emitted += chunk;
    lastChangeAt = Date.now();
    onContent(chunk);
  }, reportSession);
  const sseRequestIds = new Set<string>();
  const decoder = new TextDecoder('utf-8');
  const feedBase64 = (data: string) =>
    sseParser.feed(
      decoder.decode(Buffer.from(data, 'base64'), { stream: true }),
    );

  const onResponseReceived = (params: any) => {
    const url: string = params?.response?.url ?? '';
    const mime: string = params?.response?.mimeType ?? '';
    if (!url.includes(SSE_URL_PART) || !/event-stream/i.test(mime)) return;
    sseRequestIds.add(params.requestId);
    cdp
      .send('Network.streamResourceContent', { requestId: params.requestId })
      .then((res: any) => {
        if (res?.bufferedData) feedBase64(res.bufferedData);
      })
      .catch((e: any) => {
        logger.warn(
          `[ChatgptMcp] streamResourceContent failed: ${e?.message || e}`,
        );
      });
  };
  const onDataReceived = (params: any) => {
    if (params?.data && sseRequestIds.has(params.requestId))
      feedBase64(params.data);
  };
  cdp.on('Network.responseReceived', onResponseReceived);
  cdp.on('Network.dataReceived', onDataReceived);

  const unsubscribeTools = subscribeToolEvents((event) => {
    if (event.phase === 'call') {
      toolCallsSeen += 1;
      toolCallsOpen += 1;
    } else {
      toolCallsOpen = Math.max(0, toolCallsOpen - 1);
    }
    lastChangeAt = Date.now();
    onToolEvent?.(event);
  });

  try {
    await typePrompt(cdp, prompt);
    await clickSend(cdp);

    const deadline = Date.now() + TIMING.RESPONSE_TIMEOUT_MS;

    while (Date.now() < deadline) {
      await sleep(TIMING.POLL_INTERVAL_MS);

      if (!sessionReported) {
        const path = (await cdp.evaluate('location.pathname')) as string | null;
        const m = path ? CONVERSATION_PATH_REGEX.exec(path) : null;
        if (m) reportSession(m[1]);
      }

      if (!sseActive) {
        const count = ((await cdp.evaluate(countAssistantExpr)) as number) ?? 0;
        if (count > baseCount) {
          const text =
            ((await cdp.evaluate(lastAssistantTextExpr)) as string) ?? '';
          if (text.length > emitted.length && text.startsWith(emitted)) {
            onContent(text.slice(emitted.length));
            emitted = text;
            lastChangeAt = Date.now();
          } else if (text !== emitted) {
            // ASSUMED: innerText đổi không theo kiểu append (render lại markdown) — bỏ qua, chờ ổn định rồi chốt
            lastChangeAt = Date.now();
          }
        }
      }

      if (toolCallsOpen > 0) continue;
      const generating = (await cdp.evaluate(isGeneratingExpr)) === true;
      const hasOutput = !!emitted || toolCallsSeen > 0;
      if (
        !generating &&
        hasOutput &&
        Date.now() - lastChangeAt >= TIMING.STABLE_DONE_MS
      ) {
        return;
      }
    }

    logger.warn('[ChatgptMcp] Response timeout');
    throw new Error('ChatGPT response timeout');
  } finally {
    unsubscribeTools();
    cdp.off('Network.responseReceived', onResponseReceived);
    cdp.off('Network.dataReceived', onDataReceived);
  }
};
