/**
 * ------------------------------------------------------------------
 * MCP Gateway Service
 * ------------------------------------------------------------------
 * Gateway MCP duy nhất (/mcp) cho ChatGPT. AIWeb2API KHÔNG tự quyết định
 * tool: danh sách tool do renderer (module Zen) đăng ký theo scope, và mọi
 * tools/call đều được chuyển ngược về renderer qua SSE để module thực thi.
 *
 * Luồng:
 * - Renderer -> POST /v1/chatgpt-mcp/tools          : đăng ký tool theo scope (vd `code:<projectId>`)
 * - ChatGPT  -> POST /mcp (tools/list)              : trả về tool hợp nhất + tham số `project_id` (= scope)
 * - ChatGPT  -> POST /mcp (tools/call)              : đẩy event `call` tới renderer qua SSE
 * - Renderer -> POST /v1/chatgpt-mcp/bridge/results : trả kết quả, gateway reply cho ChatGPT
 *
 * Main functions:
 * - registerScopeTools() : Đăng ký/ghi đè tool của một scope
 * - unregisterScope()    : Gỡ scope
 * - attachBridgeClient() : Mở kênh SSE cho renderer
 * - resolveCall()        : Nhận kết quả tool từ renderer
 * - handleMcpMessage()   : Xử lý một JSON-RPC message MCP
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import { Request, Response } from 'express';
import { randomUUID } from 'crypto';

// ── Utils ──
import { createLogger } from '../utils/logger';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('McpGateway');

const CALL_TIMEOUT_MS = 120000;
const HEARTBEAT_MS = 15000;
const SCOPE_PARAM = 'project_id';

// ─── Types ──────────────────────────────────────────────────────────────

export interface McpToolDefinition {
  name: string;
  title?: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties?: Record<string, unknown>;
    required?: string[];
  };
  annotations?: Record<string, unknown>;
}

interface McpToolResult {
  isError?: boolean;
  content: { type: 'text'; text: string }[];
}

interface PendingCall {
  resolve: (result: McpToolResult) => void;
  timer: NodeJS.Timeout;
  name: string;
  scope: string;
}

export interface McpToolEvent {
  phase: 'call' | 'result';
  call_id: string;
  scope: string;
  name: string;
  arguments?: Record<string, unknown>;
  output?: string;
  is_error?: boolean;
}

// ─── State ──────────────────────────────────────────────────────────────

const scopes = new Map<string, McpToolDefinition[]>();
const scopeOwners = new Map<string, string>();
const bridgeClients: Response[] = [];
const pending = new Map<string, PendingCall>();
const toolListeners = new Set<(event: McpToolEvent) => void>();

export const subscribeToolEvents = (
  listener: (event: McpToolEvent) => void,
): (() => void) => {
  toolListeners.add(listener);
  return () => {
    toolListeners.delete(listener);
  };
};

const emitToolEvent = (event: McpToolEvent): void => {
  for (const listener of toolListeners) {
    try {
      listener(event);
    } catch (e: any) {
      logger.warn(`[McpGateway] tool listener error: ${e?.message || e}`);
    }
  }
};

// ─── Helpers ────────────────────────────────────────────────────────────

const textResult = (text: string, isError = false): McpToolResult => ({
  ...(isError ? { isError: true } : {}),
  content: [{ type: 'text', text }],
});

// ASSUMED: cùng tên tool ở nhiều scope thì dùng schema của scope đăng ký đầu tiên
const buildToolList = (): McpToolDefinition[] => {
  const byName = new Map<
    string,
    { def: McpToolDefinition; scopeIds: string[] }
  >();
  for (const [scope, tools] of scopes) {
    for (const tool of tools) {
      const entry = byName.get(tool.name);
      if (entry) entry.scopeIds.push(scope);
      else byName.set(tool.name, { def: tool, scopeIds: [scope] });
    }
  }
  return Array.from(byName.values()).map(({ def, scopeIds }) => ({
    ...def,
    description: `${def.description} Requires \`${SCOPE_PARAM}\`: the id of the project/module this call targets.`,
    inputSchema: {
      ...def.inputSchema,
      type: 'object' as const,
      properties: {
        ...(def.inputSchema?.properties ?? {}),
        [SCOPE_PARAM]: {
          type: 'string',
          enum: scopeIds,
          description: 'ID của project/module nhận lệnh gọi này',
        },
      },
      required: Array.from(
        new Set([SCOPE_PARAM, ...(def.inputSchema?.required ?? [])]),
      ),
    },
  }));
};

const callTool = (
  name: string,
  args: Record<string, unknown> = {},
): Promise<McpToolResult> => {
  const { [SCOPE_PARAM]: scope, ...forwardArgs } = args;
  logger.warn(
    `[DEBUG][McpGateway] tools/call name=${name} ${SCOPE_PARAM}=${JSON.stringify(scope)} (type=${typeof scope}) forwardArgs=${JSON.stringify(forwardArgs).slice(0, 300)}`,
  );
  if (typeof scope !== 'string' || !scope) {
    return Promise.resolve(textResult(`${SCOPE_PARAM} is required`, true));
  }
  const tools = scopes.get(scope);
  if (!tools)
    logger.warn(
      `[DEBUG][McpGateway] unknown scope=${scope} known=${JSON.stringify(Array.from(scopes.keys()))} bridgeClients=${bridgeClients.length}`,
    );
  if (!tools)
    return Promise.resolve(
      textResult(`unknown ${SCOPE_PARAM}: ${scope}`, true),
    );
  logger.warn(
    `[DEBUG][McpGateway] scope=${scope} matched: toolsInScope=${tools.length} hasTool=${tools.some((t) => t.name === name)} bridgeClients=${bridgeClients.length} scopeOwner=${scopeOwners.get(scope) ?? 'none'}`,
  );
  if (!tools.some((t) => t.name === name)) {
    return Promise.resolve(
      textResult(`tool '${name}' is not available in ${scope}`, true),
    );
  }
  const client = bridgeClients[bridgeClients.length - 1];
  if (!client) {
    logger.warn(
      `[DEBUG][McpGateway] no bridge client for name=${name} scope=${scope}`,
    );
    return Promise.resolve(
      textResult('renderer bridge is not connected', true),
    );
  }

  const callId = randomUUID();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(callId);
      logger.warn(
        `[DEBUG][McpGateway] call ${callId} timeout name=${name} scope=${scope}`,
      );
      const timeoutText = `tool '${name}' timed out after ${CALL_TIMEOUT_MS}ms`;
      emitToolEvent({
        phase: 'result',
        call_id: callId,
        scope,
        name,
        output: timeoutText,
        is_error: true,
      });
      resolve(textResult(timeoutText, true));
    }, CALL_TIMEOUT_MS);
    pending.set(callId, { resolve, timer, name, scope });
    logger.warn(
      `[DEBUG][McpGateway] dispatch call_id=${callId} -> renderer scope=${scope} name=${name} pending=${pending.size}`,
    );
    emitToolEvent({
      phase: 'call',
      call_id: callId,
      scope,
      name,
      arguments: forwardArgs,
    });
    client.write(
      `event: call\ndata: ${JSON.stringify({ call_id: callId, scope, name, arguments: forwardArgs })}\n\n`,
    );
  });
};

// ─── Functions ──────────────────────────────────────────────────────────

export const registerScopeTools = (
  scope: string,
  tools: McpToolDefinition[],
  clientId?: string,
): void => {
  const valid = tools.filter((t) => t && typeof t.name === 'string' && t.name);
  scopes.set(scope, valid);
  if (clientId) scopeOwners.set(scope, clientId);
  logger.warn(
    `[DEBUG][McpGateway] registerScope scope=${scope} tools=${JSON.stringify(valid.map((t) => t.name))} clientId=${clientId ?? 'none'} totalScopes=${scopes.size}`,
  );
};

export const unregisterScope = (scope: string): void => {
  scopes.delete(scope);
  scopeOwners.delete(scope);
};

export const listScopes = (): { scope: string; tools: McpToolDefinition[] }[] =>
  Array.from(scopes, ([scope, tools]) => ({ scope, tools }));

export const attachBridgeClient = (req: Request, res: Response): void => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(': connected\n\n');
  const clientId =
    typeof req.query.client_id === 'string' ? req.query.client_id : null;
  bridgeClients.push(res);

  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
  req.on('close', () => {
    clearInterval(heartbeat);
    const index = bridgeClients.indexOf(res);
    if (index >= 0) bridgeClients.splice(index, 1);
    if (clientId) {
      for (const [scope, owner] of scopeOwners) {
        if (owner === clientId) unregisterScope(scope);
      }
    }
  });
};

export const resolveCall = (
  callId: string,
  output: unknown,
  error?: unknown,
): boolean => {
  const entry = pending.get(callId);
  logger.warn(
    `[DEBUG][McpGateway] result call_id=${callId} found=${!!entry} scope=${entry?.scope ?? '-'} name=${entry?.name ?? '-'} error=${error ? String(error).slice(0, 200) : 'none'} outputLen=${typeof output === 'string' ? output.length : JSON.stringify(output ?? '').length}`,
  );
  if (!entry) return false;
  clearTimeout(entry.timer);
  pending.delete(callId);
  const base = {
    phase: 'result' as const,
    call_id: callId,
    scope: entry.scope,
    name: entry.name,
  };
  if (error) {
    const errorText = String(error);
    emitToolEvent({ ...base, output: errorText, is_error: true });
    entry.resolve(textResult(errorText, true));
  } else {
    const text =
      output == null
        ? ''
        : typeof output === 'string'
          ? output
          : JSON.stringify(output);
    emitToolEvent({ ...base, output: text });
    entry.resolve(textResult(text));
  }
  return true;
};

export const handleMcpMessage = async (
  msg: any,
): Promise<Record<string, unknown> | null> => {
  if (!msg || msg.id === undefined) return null;
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id, result });
  logger.warn(
    `[DEBUG][McpGateway] incoming method=${msg.method} id=${msg.id} toolName=${msg.params?.name ?? '-'} ${SCOPE_PARAM}=${JSON.stringify(msg.params?.arguments?.[SCOPE_PARAM])} knownScopes=${JSON.stringify(Array.from(scopes.keys()))}`,
  );

  switch (msg.method) {
    case 'initialize':
      return ok({
        protocolVersion: msg.params?.protocolVersion ?? '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'aiweb2api-mcp-gateway', version: '1.0.0' },
      });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: buildToolList() });
    case 'tools/call':
      return ok(await callTool(msg.params?.name, msg.params?.arguments));
    default:
      return {
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32601, message: `Method not found: ${msg.method}` },
      };
  }
};
