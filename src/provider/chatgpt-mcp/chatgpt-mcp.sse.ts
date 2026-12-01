/**
 * ------------------------------------------------------------------
 * ChatGPT MCP SSE Parser
 * ------------------------------------------------------------------
 * Parse SSE stream của https://chatgpt.com/backend-api/f/conversation
 * (delta_encoding v1) và trích text của assistant (channel `final`).
 *
 * Main functions:
 * - createSseParser() : Tạo parser nhận từng chunk text SSE
 * ------------------------------------------------------------------
 */

// ─── Constants ──────────────────────────────────────────────────────────
const TEXT_PATH = '/message/content/parts/0';
const CONVERSATION_ID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ─── Types ──────────────────────────────────────────────────────────────

export interface SseParser {
  feed: (chunk: string) => void;
}

// ─── Functions ──────────────────────────────────────────────────────────

export const createSseParser = (
  onText: (chunk: string) => void,
  onConversationId?: (conversationId: string) => void,
): SseParser => {
  let buffer = '';
  let conversationIdReported = false;
  let isFinal = false;
  let lastPath = '';
  let lastOp = 'append';

  const applyOp = (op: any): void => {
    if (!op || typeof op !== 'object') return;
    const path = typeof op.p === 'string' ? op.p : lastPath;
    const kind = typeof op.o === 'string' ? op.o : lastOp;
    lastPath = path;
    lastOp = kind;
    if (isFinal && path === TEXT_PATH && kind === 'append' && typeof op.v === 'string') {
      onText(op.v);
    }
  };

  const handle = (obj: any): void => {
    if (!obj || typeof obj !== 'object') return;

    const convId =
      obj.conversation_id ??
      (obj.v && typeof obj.v === 'object' ? obj.v.conversation_id : undefined);
    if (
      !conversationIdReported &&
      typeof convId === 'string' &&
      CONVERSATION_ID_REGEX.test(convId)
    ) {
      conversationIdReported = true;
      onConversationId?.(convId);
    }

    const message = obj.v && typeof obj.v === 'object' && !Array.isArray(obj.v) ? obj.v.message : null;
    if (message && typeof message === 'object') {
      isFinal = message.author?.role === 'assistant' && message.channel === 'final';
      lastPath = '';
      lastOp = 'append';
      const first = message.content?.parts?.[0];
      if (isFinal && typeof first === 'string' && first) onText(first);
      return;
    }

    if (Array.isArray(obj.v)) {
      obj.v.forEach(applyOp);
      return;
    }

    if (typeof obj.v === 'string') applyOp(obj);
  };

  const feed = (chunk: string): void => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        handle(JSON.parse(payload));
      } catch {
        // dòng không phải JSON (ping/marker) — bỏ qua
      }
    }
  };

  return { feed };
};