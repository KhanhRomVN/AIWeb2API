/**
 * ------------------------------------------------------------------
 * ChatGPT MCP Controller
 * ------------------------------------------------------------------
 * API cho provider ChatGPT MCP: mở session (browser + tunnel), xem trạng thái
 * và cầu nối MCP gateway <-> renderer (tool do module Zen quyết định).
 *
 * Main functions:
 * - startChatgptMcpSessionHandler() : POST /v1/chatgpt-mcp/sessions
 * - getChatgptMcpTunnelStatus()     : GET  /v1/chatgpt-mcp/tunnel
 * - getChatgptMcpSessionStatus()    : GET  /v1/chatgpt-mcp/sessions/:accountId/status
 * - registerChatgptMcpTools()       : POST /v1/chatgpt-mcp/tools
 * - openChatgptMcpBridge()          : GET  /v1/chatgpt-mcp/bridge/events (SSE)
 * - submitChatgptMcpResult()        : POST /v1/chatgpt-mcp/bridge/results
 * - handleMcpRequest()              : POST /mcp
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import { Request, Response } from 'express';
import { sendError } from '../responses';

// ── Services ──
import { startChatgptMcpSession } from '../../services/chatgpt-mcp-session.service';
import { getTunnelStatus } from '../../services/tunnel.service';
import {
  registerScopeTools,
  listScopes,
  attachBridgeClient,
  resolveCall,
  handleMcpMessage,
} from '../../services/mcp-gateway.service';

// ── Providers ──
import {
  isSessionAlive,
  ensureSession,
  getRememberedSession,
} from '../../provider/chatgpt-mcp/chatgpt-mcp.browser';

// ── Repositories ──
import { findAccountById } from '../../repositories/account.repository';

// ── Utils ──
import { createLogger } from '../../utils/logger';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('ChatgptMcpController');

// ─── Handlers ───────────────────────────────────────────────────────────

// POST /v1/chatgpt-mcp/sessions
export const startChatgptMcpSessionHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { email, profile_folder, project_id } = req.body ?? {};
    if (typeof email !== 'string' || !email.trim()) {
      sendError(res, 400, 'email is required', 'BAD_REQUEST');
      return;
    }

    const data = await startChatgptMcpSession({
      email: email.trim(),
      profileFolder: profile_folder,
      projectId: project_id,
    });
    res.status(200).json({ success: true, data });
  } catch (error: any) {
    logger.error('[DEBUG][Controller] start session failed', error);
    sendError(
      res,
      500,
      error.message || 'Failed to start session',
      'SESSION_START_FAILED',
    );
  }
};

// GET /v1/chatgpt-mcp/tunnel
export const getChatgptMcpTunnelStatus = (
  _req: Request,
  res: Response,
): void => {
  res.status(200).json({ success: true, data: getTunnelStatus() });
};

// GET /v1/chatgpt-mcp/sessions/:accountId/status
export const getChatgptMcpSessionStatus = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const alive = await isSessionAlive(String(req.params.accountId));
  res.status(200).json({ success: true, data: { alive } });
};

// POST /v1/chatgpt-mcp/sessions/:accountId/open
export const openChatgptMcpSession = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const accountId = String(req.params.accountId);
    const account: any = await findAccountById(accountId);
    const userDataDir: string | undefined = account?.user_data_dir;
    if (!userDataDir) {
      sendError(
        res,
        404,
        'account has no browser profile',
        'PROFILE_NOT_FOUND',
      );
      return;
    }
    await ensureSession(
      getRememberedSession(accountId) ?? { accountId, userDataDir },
    );
    res
      .status(200)
      .json({
        success: true,
        data: { alive: await isSessionAlive(accountId) },
      });
  } catch (error: any) {
    logger.error('[DEBUG][Controller] open session failed', error);
    sendError(
      res,
      500,
      error.message || 'Failed to open browser',
      'SESSION_OPEN_FAILED',
    );
  }
};

// GET /v1/chatgpt-mcp/tools
export const listChatgptMcpTools = (_req: Request, res: Response): void => {
  res.status(200).json({ success: true, data: listScopes() });
};

// POST /v1/chatgpt-mcp/tools
export const registerChatgptMcpTools = (req: Request, res: Response): void => {
  const { scope, tools, client_id } = req.body ?? {};
  if (typeof scope !== 'string' || !scope.trim() || !Array.isArray(tools)) {
    sendError(res, 400, 'scope and tools[] are required', 'BAD_REQUEST');
    return;
  }
  registerScopeTools(
    scope.trim(),
    tools,
    typeof client_id === 'string' ? client_id : undefined,
  );
  res
    .status(200)
    .json({
      success: true,
      data: { scope: scope.trim(), count: tools.length },
    });
};

// GET /v1/chatgpt-mcp/bridge/events
export const openChatgptMcpBridge = (req: Request, res: Response): void => {
  attachBridgeClient(req, res);
};

// POST /v1/chatgpt-mcp/bridge/results
export const submitChatgptMcpResult = (req: Request, res: Response): void => {
  const { call_id, output, error } = req.body ?? {};
  if (typeof call_id !== 'string' || !call_id) {
    sendError(res, 400, 'call_id is required', 'BAD_REQUEST');
    return;
  }
  const found = resolveCall(call_id, output, error);
  if (!found) {
    sendError(
      res,
      404,
      'call_id not found or already resolved',
      'CALL_NOT_FOUND',
    );
    return;
  }
  res.status(200).json({ success: true });
};

// POST /mcp
export const handleMcpRequest = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const reply = await handleMcpMessage(req.body);
    if (reply === null) {
      res.status(202).end();
      return;
    }
    res.status(200).json(reply);
  } catch (error: any) {
    logger.error('[DEBUG][Controller] MCP request failed', error);
    res.status(500).json({
      jsonrpc: '2.0',
      id: req.body?.id ?? null,
      error: { code: -32603, message: error.message || 'Internal error' },
    });
  }
};
