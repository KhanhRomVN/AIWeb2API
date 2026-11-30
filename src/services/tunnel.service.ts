/**
 * ------------------------------------------------------------------
 * Tunnel Service
 * ------------------------------------------------------------------
 * Quản lý tiến trình `ngrok` expose server AIWeb2API ra public bằng
 * NGROK_DOMAIN (static domain). Tunnel được tạo lazy, dùng chung cho mọi project.
 *
 * Env (do welcome TUI nhập, lưu ở preferences.json và nạp vào process.env):
 * - NGROK_AUTHTOKEN : Authtoken ngrok
 * - NGROK_DOMAIN    : Static domain đã đăng ký ở dashboard ngrok
 * - NGROK_PATH      : Đường dẫn binary (mặc định ~/.local/bin/ngrok hoặc `ngrok`)
 *
 * Main functions:
 * - ensureTunnel()    : Khởi động tunnel nếu chưa chạy, chờ kết nối
 * - getTunnelStatus() : Trạng thái hiện tại
 * - stopTunnel()      : Dừng tunnel
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// ── External ──
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawn, ChildProcess } from 'child_process';

// ── Config ──
import { getServerConfig } from '../config/server.config';

// ── Utils ──
import { createLogger } from '../utils/logger';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('TunnelService');

const CONNECT_TIMEOUT_MS = 30000;
const POLL_INTERVAL_MS = 500;
const NGROK_API_URL = 'http://127.0.0.1:4040/api/tunnels';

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

let proc: ChildProcess | null = null;
let state: TunnelState = 'stopped';
let lastError: string | null = null;
let runtimePublicUrl: string | null = null;
let startPromise: Promise<TunnelStatus> | null = null;
const projects = new Set<string>();

// ─── Helpers ────────────────────────────────────────────────────────────

const redact = (text: string, secret: string): string =>
  secret ? text.split(secret).join('***') : text;

const resolveBinary = (): string => {
  const fromEnv = process.env.NGROK_PATH?.trim();
  if (fromEnv) return fromEnv;
  const local = path.join(os.homedir(), '.local', 'bin', 'ngrok');
  return fs.existsSync(local) ? local : 'ngrok';
};

const getDomain = (): string => process.env.NGROK_DOMAIN?.trim() ?? '';

const getPublicUrl = (): string | null => {
  if (runtimePublicUrl) return runtimePublicUrl;
  const domain = getDomain();
  return domain ? `https://${domain}` : null;
};

const fetchPublicUrl = async (): Promise<string | null> => {
  try {
    const res = await fetch(NGROK_API_URL);
    const data = (await res.json()) as { tunnels?: { public_url: string }[] };
    const tunnel = data.tunnels?.find((t) =>
      t.public_url.startsWith('https://'),
    );
    return tunnel?.public_url ?? null;
  } catch {
    return null;
  }
};

// ─── Functions ──────────────────────────────────────────────────────────

export const getTunnelStatus = (): TunnelStatus => ({
  state,
  pid: proc?.pid ?? null,
  publicUrl: getPublicUrl(),
  error: lastError,
  projects: Array.from(projects),
});

const startProcess = (authToken: string): Promise<TunnelStatus> =>
  new Promise((resolve, reject) => {
    const binary = resolveBinary();
    // ASSUMED: tunnel trỏ vào port của chính server AIWeb2API
    const port = getServerConfig().port;
    const domain = getDomain();
    const args = ['http', String(port)];
    if (domain) args.push(`--url=${domain}`);

    state = 'starting';
    lastError = null;
    runtimePublicUrl = null;

    const childEnv = authToken
      ? { ...process.env, NGROK_AUTHTOKEN: authToken }
      : process.env;
    const child = spawn(binary, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: childEnv,
    });
    proc = child;
    let settled = false;

    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(poller);
      fn();
    };

    const timer = setTimeout(() => {
      settle(() => {
        logger.warn(
          `[DEBUG][Tunnel] Timeout ${CONNECT_TIMEOUT_MS}ms chờ kết nối (state=${state}) — tunnel vẫn có thể đang kết nối`,
        );
        resolve(getTunnelStatus());
      });
    }, CONNECT_TIMEOUT_MS);

    const poller = setInterval(async () => {
      const url = await fetchPublicUrl();
      if (!url || settled) return;
      runtimePublicUrl = url;
      state = 'connected';
      settle(() => resolve(getTunnelStatus()));
    }, POLL_INTERVAL_MS);

    const onData = (source: 'stdout' | 'stderr') => (data: Buffer) => {
      for (const raw of data.toString().split('\n')) {
      }
    };

    child.stdout?.on('data', onData('stdout'));
    child.stderr?.on('data', onData('stderr'));

    child.on('error', (err: NodeJS.ErrnoException) => {
      state = 'error';
      lastError =
        err.code === 'ENOENT'
          ? `Không tìm thấy binary "${binary}". Cài ngrok hoặc đặt NGROK_PATH`
          : err.message;
      logger.error(`[DEBUG][Tunnel] spawn error: ${lastError}`);
      proc = null;
      settle(() => reject(new Error(lastError as string)));
    });

    child.on('exit', (code, signal) => {
      logger.warn(`[DEBUG][Tunnel] exit: code=${code} signal=${signal}`);
      if (proc === child) proc = null;
      runtimePublicUrl = null;
      if (state !== 'error') state = 'stopped';
      if (code && code !== 0) lastError = `ngrok exit code=${code}`;
      settle(() => reject(new Error(lastError ?? 'ngrok exited early')));
    });
  });

export const ensureTunnel = async (
  projectId?: string,
): Promise<TunnelStatus> => {
  if (projectId) projects.add(projectId);

  const authToken = process.env.NGROK_AUTHTOKEN?.trim() ?? '';
  if (!authToken) {
    state = 'error';
    lastError =
      'NGROK_AUTHTOKEN is empty (nhập ở màn hình welcome khi khởi động server)';
    logger.error(`[DEBUG][Tunnel] ${lastError}`);
    throw new Error(lastError);
  }

  if (proc && (state === 'connected' || state === 'starting')) {
    if (startPromise) return startPromise;
    return getTunnelStatus();
  }

  startPromise = startProcess(authToken).finally(() => {
    startPromise = null;
  });
  return startPromise;
};

export const stopTunnel = (): void => {
  if (!proc) return;
  proc.kill();
  proc = null;
  runtimePublicUrl = null;
  state = 'stopped';
  projects.clear();
};
