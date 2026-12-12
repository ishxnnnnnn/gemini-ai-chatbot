import express from 'express';
import cors from 'cors';
import { createChatRouter } from './routes/chatRoutes.js';
import { createChatController } from './controllers/chatController.js';
import { ChatStore } from './services/chatStore.js';
import { createGeminiGenerator, isMissingOrPlaceholderApiKey } from './services/gemini.js';
import { securityHeaders, createRateLimiter, corsOptionsFrom } from './middleware/security.js';

/**
 * Build the Express app. Everything external is injectable for tests.
 */
export function createApp(options = {}) {
  const env = options.env ?? process.env;
  const store = options.store ?? new ChatStore();

  const getGenerator = options.getGenerator ?? (() => {
    const apiKey = env.GEMINI_API_KEY?.trim();
    if (isMissingOrPlaceholderApiKey(apiKey)) return null;
    return createGeminiGenerator({ apiKey });
  });

  const apiLimiter = options.apiLimiter ?? createRateLimiter({
    windowMs: 60_000,
    max: Number(env.API_RATE_LIMIT) || 120,
  });
  const chatLimiter = options.chatLimiter ?? createRateLimiter({
    windowMs: 60_000,
    max: Number(env.CHAT_RATE_LIMIT) || 20,
    message: 'You are sending messages too quickly. Please wait a moment and try again.',
  });

  const app = express();
  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', Number(env.TRUST_PROXY) || env.TRUST_PROXY);

  app.use(securityHeaders);
  app.use(cors(corsOptionsFrom(env.CORS_ORIGINS)));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', apiLimiter);

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', geminiConfigured: !isMissingOrPlaceholderApiKey(env.GEMINI_API_KEY) });
  });

  const controller = createChatController({ store, getGenerator });
  app.use('/api/chat', createChatRouter({ ...controller, chatLimiter }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  // Final error handler: never leak stack traces.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });
    console.error('Unhandled error:', err.message);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  app.locals.store = store;
  return app;
}
