import { Router } from 'express';

const router = Router();

// ─── App version (read once at startup) ─────────────────────────────────
let APP_VERSION = '?.?.?';
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const pkg = require('../../../package.json');
  APP_VERSION = pkg.version ?? APP_VERSION;
} catch {
  // ignored inside the binary
}

// Health check
router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    aiweb2api: 'khanhromvn/AIWeb2API',
    version: `v${APP_VERSION}`,
    timestamp: new Date().toISOString(),
  });
});

// Route modules
import chatRouter from './chat.routes';
import accountRouter from './account.routes';
import loginRouter from './login.routes';
import providerRouter from './provider.routes';
import modelRouter from './model.routes';
import statsRouter from './stats.routes';
import proxyRouter from './proxy.routes';
import uploadRouter from './upload.routes';
import configRouter from './config.routes';
import fsRouter from './fs.routes';
import decisionRouter from './decision.routes';

// Mount routes
router.use('/chat', chatRouter);
router.use('/accounts/login', loginRouter);
router.use('/accounts', accountRouter);
router.use('/providers', providerRouter);
router.use('/models', modelRouter);
router.use('/stats', statsRouter);
router.use('/proxy', proxyRouter);
router.use('/uploads', uploadRouter);
router.use('/config', configRouter);
router.use('/fs', fsRouter);
router.use('/decision', decisionRouter);

export default router;
