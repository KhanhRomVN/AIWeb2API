/**
 * Process Handlers
 * ------------------------------------------------------------------
 * Đăng ký shutdown và chặn lỗi không bắt được làm sập server.
 *
 * Main functions:
 * - registerProcessHandlers() : SIGTERM/SIGINT + unhandledRejection/uncaughtException
 * ------------------------------------------------------------------
 */
import { closeImpersonateClient } from '../infra/http/impersonate-client';
import { createLogger } from '../utils/logger';

const logger = createLogger('Startup');

/** @param exitOnShutdown `true` khi chạy CLI trực tiếp (process.exit sau khi dọn dẹp). */
export const registerProcessHandlers = (exitOnShutdown: boolean): void => {
  const shutdown = () => {
    // Đóng subprocess cycletls (Go) để không bị leak sau khi thoát.
    closeImpersonateClient()
      .catch(() => {})
      .finally(() => {
        if (exitOnShutdown) process.exit(0);
      });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  // Tránh unhandled rejection (vd. browser đóng giữa lúc login) làm sập server.
  process.on('unhandledRejection', (reason: any) => {
    logger.error(
      '[Server] Unhandled promise rejection (server kept alive):',
      reason,
    );
  });

  process.on('uncaughtException', (err: Error) => {
    logger.error('[Server] Uncaught exception (server kept alive):', err);
  });
};
