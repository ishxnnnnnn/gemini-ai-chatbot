import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { createApp } from '../app.js';
import { ChatStore } from '../services/chatStore.js';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

/** Real text-based PDF ("Quarterly revenue was 42 million. Revenue grew 17 percent ..."). */
export const SAMPLE_PDF = readFileSync(join(fixtures, 'sample.pdf'));
/** Valid PDF with a page but no extractable text (like a scanned document). */
export const BLANK_PDF = readFileSync(join(fixtures, 'blank.pdf'));

export const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
export const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);

/** A fake Gemini generator that records requests. */
export function fakeGenerator(impl) {
  const calls = [];
  const generate = async (request) => {
    calls.push(request);
    if (impl) return impl(request, calls.length);
    return { text: `reply ${calls.length}`, model: 'fake-model' };
  };
  generate.calls = calls;
  return generate;
}

const passThrough = (req, res, next) => next();

/** Start an app on a random port. Returns { url, store, close }. */
export async function startServer(options = {}) {
  const store = options.store ?? new ChatStore({ sweepIntervalMs: 0 });
  const generate = options.generate ?? fakeGenerator();
  const app = createApp({
    env: options.env ?? { GEMINI_API_KEY: 'test-key' },
    store,
    getGenerator: options.getGenerator ?? (() => generate),
    apiLimiter: options.apiLimiter ?? passThrough,
    chatLimiter: options.chatLimiter ?? passThrough,
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    store,
    generate,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export function chatForm({ chatId = 'chat_1', message = 'hello', document, image } = {}) {
  const form = new FormData();
  if (chatId != null) form.append('chatId', chatId);
  if (message != null) form.append('message', message);
  if (document) form.append('document', new Blob([document.data]), document.name);
  if (image) form.append('image', new Blob([image.data]), image.name);
  return form;
}

export async function postChat(url, fields) {
  const res = await fetch(`${url}/api/chat`, { method: 'POST', body: chatForm(fields) });
  return { status: res.status, headers: res.headers, body: await res.json() };
}
