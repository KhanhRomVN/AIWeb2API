/**
 * ------------------------------------------------------------------
 * MCP Controller
 * ------------------------------------------------------------------
 * API MCP dùng chung cho mọi provider *-mcp: trạng thái tunnel, đăng ký tool,
 * cầu nối MCP gateway <-> renderer (tool do module Zen quyết định) và endpoint /mcp.
 *
 * Main functions:
 * - getMcpTunnelStatus() : GET  /v1/mcp/tunnel
 * - listMcpTools()       : GET  /v1/mcp/tools
 * - registerMcpTools()   : POST /v1/mcp/tools
 * - openMcpBridge()      : GET  /v1/mcp/bridge/events (SSE)
 * - submitMcpResult()    : POST /v1/mcp/bridge/results
 * - handleMcpRequest()   : POST /mcp
 * - startMcpSessionHandler() : POST /v1/mcp/:providerId/sessions
 * - getMcpSessionStatus()    : GET  /v1/mcp/:providerId/sessions/:accountId/status
 * - openMcpSession()         : POST /v1/mcp/:providerId/sessions/:accountId/open
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import { Request, Response } from 'express';
import { sendError } from '../responses';

// ── Providers ──
import { providerRegistry } from '../../provider/registry';

// ── Repositories ──
import {
  findAccountById,
  findAccountByEmailAndProvider,
} from '../../repositories/account.repository';

// ── Services ──
import { getTunnelStatus } from '../../services/tunnel.service';
import {
  registerScopeTools,
  listScopes,
  attachBridgeClient,
  resolveCall,
  handleMcpMessage,
} from '../../services/mcp-gateway.service';

// ─── Handlers ───────────────────────────────────────────────────────────

// GET /v1/mcp/tunnel
export const getMcpTunnelStatus = (_req: Request, res: Response): void => {
  res.status(200).json({ success: true, data: getTunnelStatus() });
};

// GET /v1/mcp/tools
export const listMcpTools = (_req: Request, res: Response): void => {
  res.status(200).json({ success: true, data: listScopes() });
};

// POST /v1/mcp/tools
export const registerMcpTools = (req: Request, res: Response): void => {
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
  res.status(200).json({
    success: true,
    data: { scope: scope.trim(), count: tools.length },
  });
};

// GET /v1/mcp/bridge/events
export const openMcpBridge = (req: Request, res: Response): void => {
  attachBridgeClient(req, res);
};

// POST /v1/mcp/bridge/results
export const submitMcpResult = (req: Request, res: Response): void => {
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
    res.status(500).json({
      jsonrpc: '2.0',
      id: req.body?.id ?? null,
      error: { code: -32603, message: error.message || 'Internal error' },
    });
  }
};

// ─── Provider MCP Sessions ──────────────────────────────────────────────

const resolveMcpSession = (req: Request, res: Response) => {
  const providerId = String(req.params.providerId);
  const cap = providerRegistry.getProvider(providerId)?.mcpSession;
  if (!cap) {
    sendError(
      res,
      404,
      `provider '${providerId}' does not support MCP session`,
      'MCP_NOT_SUPPORTED',
    );
    return null;
  }
  return { providerId, cap };
};

const findMcpAccount = (providerId: string, idOrEmail: string) =>
  idOrEmail.includes('@')
    ? findAccountByEmailAndProvider(idOrEmail, providerId)
    : findAccountById(idOrEmail);

// POST /v1/mcp/:providerId/sessions
export const startMcpSessionHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const target = resolveMcpSession(req, res);
  if (!target) return;
  try {
    const { email, profile_folder, project_id } = req.body ?? {};
    if (typeof email !== 'string' || !email.trim()) {
      sendError(res, 400, 'email is required', 'BAD_REQUEST');
      return;
    }
    const data = await target.cap.start({
      email: email.trim(),
      profileFolder: profile_folder,
      projectId: project_id,
    });
    res.status(200).json({ success: true, data });
  } catch (error: any) {
    sendError(
      res,
      500,
      error.message || 'Failed to start session',
      'SESSION_START_FAILED',
    );
  }
};

// GET /v1/mcp/:providerId/sessions/:accountId/status
export const getMcpSessionStatus = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const target = resolveMcpSession(req, res);
  if (!target) return;
  try {
    const account: any = await findMcpAccount(
      target.providerId,
      String(req.params.accountId),
    );
    const alive = account ? await target.cap.isAlive(account.id) : false;
    res.status(200).json({ success: true, data: { alive } });
  } catch {
    res.status(200).json({ success: true, data: { alive: false } });
  }
};

// POST /v1/mcp/:providerId/sessions/:accountId/open
export const openMcpSession = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const target = resolveMcpSession(req, res);
  if (!target) return;
  try {
    const account: any = await findMcpAccount(
      target.providerId,
      String(req.params.accountId),
    );
    if (!account) {
      sendError(res, 404, 'Account not found', 'ACCOUNT_NOT_FOUND');
      return;
    }
    if (!account.user_data_dir) {
      sendError(res, 404, 'account has no browser profile', 'PROFILE_NOT_FOUND');
      return;
    }
    await target.cap.open({ id: account.id, user_data_dir: account.user_data_dir });
    res.status(200).json({
      success: true,
      data: { alive: await target.cap.isAlive(account.id) },
    });
  } catch (error: any) {
    sendError(
      res,
      500,
      error.message || 'Failed to open browser',
      'SESSION_OPEN_FAILED',
    );
  }
};