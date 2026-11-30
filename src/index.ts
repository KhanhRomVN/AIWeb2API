/**
 * ------------------------------------------------------------------
 * Entry Point
 * ------------------------------------------------------------------
 * Điểm khởi chạy của backend: khởi tạo database, start HTTP + WebSocket
 * server và các background service.
 *
 * Main functions:
 * - startBackend() : Khởi động toàn bộ backend (có thể import từ extension)
 * ------------------------------------------------------------------
 */

// ─── Imports ────────────────────────────────────────────────────────────
// Thứ tự quan trọng: env và network-fix phải chạy trước mọi module khác.
import './bootstrap/env';
import './bootstrap/network-fix';

import { startServer } from './bootstrap/server';
import { registerProcessHandlers } from './bootstrap/process-handlers';
import { initAllDatabases } from './database';
import { startWebSocketServer } from './infra/ws/websocket-server';
import { accountRefreshService } from './services/account-refresh.service';
import { createLogger } from './utils/logger';

// ─── Constants ──────────────────────────────────────────────────────────
const logger = createLogger('Startup');

const DEFAULT_HTTP_PORT = 8888;
/** WS port = HTTP port + 11 (8888→8899). Nếu bị chiếm, startWebSocketServer tự tìm port trống kế tiếp. */
const WS_PORT_OFFSET = 11;

const isCliEntry = require.main === module;

// ─── Main ──────────────────────────────────────────────────────────────

export const startBackend = async (options?: {
  dbPath?: string;
}): Promise<void> => {
  try {
    initAllDatabases(options?.dbPath);
  } catch (error) {
    logger.error('Failed to initialize database', error);
    if (isCliEntry) process.exit(1);
    throw error;
  }

  const result = await startServer();

  if (result.success) {
    await startWebSocketServer((result.port ?? DEFAULT_HTTP_PORT) + WS_PORT_OFFSET);
    accountRefreshService.start();
  } else {
    logger.error(`Failed to start server: ${result.error}`);
    if (isCliEntry) process.exit(1);
    throw new Error(result.error);
  }

  registerProcessHandlers(isCliEntry);
};

// ─── CLI Entry ─────────────────────────────────────────────────────────

/** Đọc `--db-path=<p>` hoặc `--db-path <p>` từ argv. */
const parseDbPath = (args: string[]): string | undefined => {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--db-path=')) return arg.split('=')[1];
    if (arg === '--db-path' && i + 1 < args.length) return args[i + 1];
  }
  return undefined;
};

if (isCliEntry) {
  startBackend({ dbPath: parseDbPath(process.argv.slice(2)) }).catch((err) => {
    logger.error('Unhandled startup error', err);
    process.exit(1);
  });
}
