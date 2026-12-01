import { Router } from 'express';
import { APP_VERSION } from '../../config/version';

const router = Router();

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
import tokenRouter from './token.routes';
import proxyRouter from './proxy.routes';
import uploadRouter from './upload.routes';
import configRouter from './config.routes';
import fsRouter from './fs.routes';
import decisionRouter from './decision.routes';
import {
  getMcpTunnelStatus,
  listMcpTools,
  registerMcpTools,
  openMcpBridge,
  submitMcpResult,
  startMcpSessionHandler,
  getMcpSessionStatus,
  openMcpSession,
} from '../controllers/mcp.controller';

// Mount routes
router.use('/chat', chatRouter);
router.use('/accounts/login', loginRouter);
router.use('/accounts', accountRouter);
router.use('/providers', providerRouter);
router.use('/models', modelRouter);
router.use('/stats', statsRouter);
router.use('/tokens', tokenRouter);
router.use('/proxy', proxyRouter);
router.use('/uploads', uploadRouter);
router.use('/config', configRouter);
router.use('/fs', fsRouter);
router.use('/decision', decisionRouter);
router.post('/mcp/:providerId/sessions', startMcpSessionHandler);
router.get('/mcp/:providerId/sessions/:accountId/status', getMcpSessionStatus);
router.post('/mcp/:providerId/sessions/:accountId/open', openMcpSession);
router.get('/mcp/tunnel', getMcpTunnelStatus);
router.get('/mcp/tools', listMcpTools);
router.post('/mcp/tools', registerMcpTools);
router.get('/mcp/bridge/events', openMcpBridge);
router.post('/mcp/bridge/results', submitMcpResult);

export default router;