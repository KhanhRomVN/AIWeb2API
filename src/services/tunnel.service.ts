/**
 * ------------------------------------------------------------------
 * Tunnel Service
 * ------------------------------------------------------------------
 * Expose server AIWeb2API ra public qua ngrok bằng thư viện npm `@ngrok/ngrok`
 * (đã kèm native binary cho Linux/Windows/macOS, không cần cài ngrok CLI).
 * Tunnel được tạo lazy, dùng chung cho mọi project.
 *
 * Env (do welcome TUI nhập, lưu ở preferences.json và nạp vào process.env):
 * - NGROK_AUTHTOKEN : Authtoken ngrok
 * - NGROK_DOMAIN    : Static domain đã đăng ký ở dashboard ngrok
 *
 * Main functions:
 * - ensureTunnel()    : Khởi động tunnel nếu chưa chạy, chờ kết nối
 * - getTunnelStatus() : Trạng thái hiện tại
 * - stopTunnel()      : Dừng tunnel
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import * as ngrok from '@ngrok/ngrok';

// ── Config ──
import { getServerConfig } from '../config/server.config';

// ── Utils ──
import { createLogger } from '../utils/logger';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('TunnelService');

// ─── Types ──────────────────────────────────────────────────────────────

export type TunnelState = 'stopped' | 'starting' | 'connected' | 'error';

export interface TunnelStatus {
  state: TunnelState;
  pid: number | null;
  publicUrl: string | null;
  error: string | null;
  projects: string[];
}

// ─── State ──────────────────────────────────────────────────────────────

let listener: ngrok.Listener | null = null;
let state: TunnelState = 'stopped';
let lastError: string | null = null;
let runtimePublicUrl: string | null = null;
let startPromise: Promise<TunnelStatus> | null = null;
const projects = new Set<string>();

// ─── Helpers ────────────────────────────────────────────────────────────

const getDomain = (): string => process.env.NGROK_DOMAIN?.trim() ?? '';

const getPublicUrl = (): string | null => {
  if (runtimePublicUrl) return runtimePublicUrl;
  const domain = getDomain();
  return domain ? `https://${domain}` : null;
};

// ─── Functions ──────────────────────────────────────────────────────────

export const getTunnelStatus = (): TunnelStatus => ({
  state,
  pid: null, // ASSUMED: ngrok chạy in-process nên không còn pid riêng
  publicUrl: getPublicUrl(),
  error: lastError,
  projects: Array.from(projects),
});

const startListener = async (authToken: string): Promise<TunnelStatus> => {
  state = 'starting';
  lastError = null;
  runtimePublicUrl = null;

  try {
    const domain = getDomain();
    listener = await ngrok.forward({
      addr: getServerConfig().port,
      authtoken: authToken,
      ...(domain ? { domain } : {}),
    });
    runtimePublicUrl = listener.url();
    state = 'connected';
    return getTunnelStatus();
  } catch (err: any) {
    listener = null;
    state = 'error';
    lastError = err?.message ?? String(err);
    logger.error(`[Tunnel] start error: ${lastError}`);
    throw new Error(lastError as string);
  }
};

export const ensureTunnel = async (
  projectId?: string,
): Promise<TunnelStatus> => {
  if (projectId) projects.add(projectId);

  const authToken = process.env.NGROK_AUTHTOKEN?.trim() ?? '';
  if (!authToken) {
    state = 'error';
    lastError =
      'NGROK_AUTHTOKEN is empty (nhập ở màn hình welcome khi khởi động server)';
    logger.error(`[Tunnel] ${lastError}`);
    throw new Error(lastError);
  }

  if (startPromise) return startPromise;
  if (listener && state === 'connected') return getTunnelStatus();

  startPromise = startListener(authToken).finally(() => {
    startPromise = null;
  });
  return startPromise;
};

export const stopTunnel = (): void => {
  const current = listener;
  listener = null;
  runtimePublicUrl = null;
  state = 'stopped';
  projects.clear();
  current?.close().catch((e: any) => logger.warn(`[Tunnel] close error: ${e?.message ?? e}`));
};