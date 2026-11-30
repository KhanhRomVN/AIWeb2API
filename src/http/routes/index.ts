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
import proxyRouter from './proxy.routes';
import uploadRouter from './upload.routes';
import configRouter from './config.routes';
import fsRouter from './fs.routes';
import decisionRouter from './decision.routes';
import {
  startChatgptMcpSessionHandler,
  getChatgptMcpTunnelStatus,
  getChatgptMcpSessionStatus,
  openChatgptMcpSession,
  listChatgptMcpTools,
  registerChatgptMcpTools,
  openChatgptMcpBridge,
  submitChatgptMcpResult,
} from '../controllers/chatgpt-mcp.controller';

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
router.post('/chatgpt-mcp/sessions', startChatgptMcpSessionHandler);
router.get('/chatgpt-mcp/tunnel', getChatgptMcpTunnelStatus);
router.get('/chatgpt-mcp/sessions/:accountId/status', getChatgptMcpSessionStatus);
router.post('/chatgpt-mcp/sessions/:accountId/open', openChatgptMcpSession);
router.get('/chatgpt-mcp/tools', listChatgptMcpTools);
router.post('/chatgpt-mcp/tools', registerChatgptMcpTools);
router.get('/chatgpt-mcp/bridge/events', openChatgptMcpBridge);
router.post('/chatgpt-mcp/bridge/results', submitChatgptMcpResult);

export default router;