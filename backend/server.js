import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { createApp } from './app.js';
import { isMissingOrPlaceholderApiKey } from './services/gemini.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '.env') });

const PORT = Number(process.env.PORT) || 5050;
const app = createApp();

if (isMissingOrPlaceholderApiKey(process.env.GEMINI_API_KEY)) {
  console.warn('⚠ GEMINI_API_KEY is not set. Copy backend/.env.example to backend/.env and add your key.');
}

const server = app.listen(PORT, () => {
  console.log(`✓ Server running on http://localhost:${PORT}`);
});

function shutdown() {
  app.locals.store.stop();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
