import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, postChat, fakeGenerator, SAMPLE_PDF, BLANK_PDF, PNG_BYTES } from './helpers.js';
import { ChatStore } from '../services/chatStore.js';
import { createRateLimiter } from '../middleware/security.js';

describe('chat API', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(async () => { await srv.close(); });

  test('health endpoint reports ok', async () => {
    const res = await fetch(`${srv.url}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok', geminiConfigured: true });
  });

  test('sends a message and returns the model reply', async () => {
    const { status, body } = await postChat(srv.url, { chatId: 'basic', message: 'Hello' });
    assert.equal(status, 200);
    assert.match(body.response, /^reply \d+$/);
    assert.equal(body.hasDocument, false);
    assert.equal(body.hasImage, false);
  });

  test('unknown API routes return JSON 404', async () => {
    const res = await fetch(`${srv.url}/api/nope`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Not found.' });
  });

  test('rejects missing chatId', async () => {
    const { status } = await postChat(srv.url, { chatId: null, message: 'hi' });
    assert.equal(status, 400);
  });

  test('rejects malformed chatId', async () => {
    const { status } = await postChat(srv.url, { chatId: '../etc/passwd', message: 'hi' });
    assert.equal(status, 400);
  });

  test('rejects empty / whitespace message', async () => {
    const { status, body } = await postChat(srv.url, { chatId: 'c', message: '   ' });
    assert.equal(status, 400);
    assert.match(body.error, /empty/);
  });

  test('rejects over-long message', async () => {
    const { status } = await postChat(srv.url, { chatId: 'c', message: 'x'.repeat(8001) });
    assert.equal(status, 413);
  });

  test('invalid JSON on reset gives 400', async () => {
    const res = await fetch(`${srv.url}/api/chat/reset`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad',
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'Invalid JSON body.' });
  });
});

describe('conversation memory', () => {
  test('second request includes the full previous turn (user AND assistant)', async () => {
    const srv = await startServer();
    try {
      await postChat(srv.url, { chatId: 'mem', message: 'My name is Ishan' });
      await postChat(srv.url, { chatId: 'mem', message: 'What is my name?' });
      const second = srv.generate.calls[1].contents;
      assert.deepEqual(second.map((c) => c.role), ['user', 'model', 'user']);
      assert.equal(second[0].parts[0].text, 'My name is Ishan');
      assert.equal(second[1].parts[0].text, 'reply 1');
      assert.equal(second[2].parts[0].text, 'What is my name?');
    } finally { await srv.close(); }
  });

  test('chats are isolated from each other', async () => {
    const srv = await startServer();
    try {
      await postChat(srv.url, { chatId: 'a', message: 'secret for A' });
      await postChat(srv.url, { chatId: 'b', message: 'hello from B' });
      const bContents = srv.generate.calls[1].contents;
      assert.equal(bContents.length, 1);
      assert.equal(bContents[0].parts[0].text, 'hello from B');
    } finally { await srv.close(); }
  });

  test('failed generation does not pollute history', async () => {
    let fail = true;
    const generate = fakeGenerator(() => {
      if (fail) { const e = new Error('boom'); e.status = 503; throw e; }
      return { text: 'ok', model: 'm' };
    });
    const srv = await startServer({ generate });
    try {
      const first = await postChat(srv.url, { chatId: 'f', message: 'first' });
      assert.equal(first.status, 503);
      fail = false;
      await postChat(srv.url, { chatId: 'f', message: 'second' });
      const contents = generate.calls[1].contents;
      assert.equal(contents.length, 1);
      assert.equal(contents[0].parts[0].text, 'second');
    } finally { await srv.close(); }
  });

  test('history sent to Gemini is bounded', async () => {
    const store = new ChatStore({ sweepIntervalMs: 0, maxMessages: 6 });
    const srv = await startServer({ store });
    try {
      for (let i = 0; i < 10; i += 1) await postChat(srv.url, { chatId: 'long', message: `m${i}` });
      assert.equal(store.get('long').messages.length, 6);
      const last = srv.generate.calls.at(-1).contents;
      assert.ok(last.length <= 7);
      assert.equal(last[0].role, 'user');
    } finally { await srv.close(); }
  });

  test('reset clears history', async () => {
    const srv = await startServer();
    try {
      await postChat(srv.url, { chatId: 'r', message: 'one' });
      const res = await fetch(`${srv.url}/api/chat/reset`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chatId: 'r' }),
      });
      assert.equal(res.status, 200);
      assert.ok(!srv.store.has('r'));
      await postChat(srv.url, { chatId: 'r', message: 'two' });
      assert.equal(srv.generate.calls[1].contents.length, 1);
    } finally { await srv.close(); }
  });

  test('reset rejects an invalid chatId', async () => {
    const srv = await startServer();
    try {
      const res = await fetch(`${srv.url}/api/chat/reset`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
      });
      assert.equal(res.status, 400);
    } finally { await srv.close(); }
  });
});

describe('file uploads', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(async () => { await srv.close(); });

  test('PDF upload puts document text into the system instruction', async () => {
    const { status, body } = await postChat(srv.url, {
      chatId: 'pdf', message: 'Summarize', document: { name: 'report.pdf', data: SAMPLE_PDF },
    });
    assert.equal(status, 200);
    assert.equal(body.hasDocument, true);
    assert.equal(body.documentName, 'report.pdf');
    assert.match(srv.generate.calls.at(-1).systemInstruction, /Revenue grew 17 percent/);
  });

  test('document stays available for follow-up questions', async () => {
    await postChat(srv.url, { chatId: 'pdf', message: 'And what else?' });
    assert.match(srv.generate.calls.at(-1).systemInstruction, /Revenue grew 17 percent/);
  });

  test('TXT upload works', async () => {
    const { status } = await postChat(srv.url, {
      chatId: 'txt', message: 'read', document: { name: 'n.txt', data: Buffer.from('The password hint is blue') },
    });
    assert.equal(status, 200);
    assert.match(srv.generate.calls.at(-1).systemInstruction, /password hint is blue/);
  });

  test('image upload is sent as inline data with the sniffed mime type', async () => {
    const { status, body } = await postChat(srv.url, {
      chatId: 'img', message: 'What is this?', image: { name: 'pic.png', data: PNG_BYTES },
    });
    assert.equal(status, 200);
    assert.equal(body.hasImage, true);
    const parts = srv.generate.calls.at(-1).contents.at(-1).parts;
    assert.equal(parts[1].inlineData.mimeType, 'image/png');
    assert.equal(parts[1].inlineData.data, PNG_BYTES.toString('base64'));
  });

  test('rejects unsupported extensions', async () => {
    const { status, body } = await postChat(srv.url, {
      chatId: 'bad', message: 'x', document: { name: 'a.exe', data: Buffer.from('MZ') },
    });
    assert.equal(status, 400);
    assert.match(body.error, /PDF or TXT/);
  });

  test('rejects a fake PDF', async () => {
    const { status } = await postChat(srv.url, {
      chatId: 'bad', message: 'x', document: { name: 'a.pdf', data: Buffer.from('hello') },
    });
    assert.equal(status, 400);
  });

  test('rejects a fake image', async () => {
    const { status } = await postChat(srv.url, {
      chatId: 'bad', message: 'x', image: { name: 'a.jpg', data: Buffer.from('not an image') },
    });
    assert.equal(status, 400);
  });

  test('rejects files over 10 MB with 413', async () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1, 0x61);
    const { status, body } = await postChat(srv.url, {
      chatId: 'big', message: 'x', document: { name: 'big.txt', data: big },
    });
    assert.equal(status, 413);
    assert.match(body.error, /too large/);
  });

  test('a rejected upload does not replace an earlier document', async () => {
    await postChat(srv.url, { chatId: 'keep', message: 'a', document: { name: 'k.txt', data: Buffer.from('original doc') } });
    await postChat(srv.url, { chatId: 'keep', message: 'b', document: { name: 'k.pdf', data: Buffer.from('broken') } });
    assert.equal(srv.store.get('keep').documentText, 'original doc');
  });

  test('scanned / empty PDF gives 422', async () => {
    const { status, body } = await postChat(srv.url, {
      chatId: 'scan', message: 'x', document: { name: 's.pdf', data: BLANK_PDF },
    });
    assert.equal(status, 422);
    assert.match(body.error, /No text found/);
  });
});

describe('Gemini configuration and errors', () => {
  test('missing API key returns 503 with guidance', async () => {
    const srv = await startServer({ getGenerator: () => null });
    try {
      const { status, body } = await postChat(srv.url, { chatId: 'k', message: 'hi' });
      assert.equal(status, 503);
      assert.match(body.error, /GEMINI_API_KEY/);
    } finally { await srv.close(); }
  });

  test('invalid API key error maps to 401', async () => {
    const generate = fakeGenerator(() => { throw new Error('[400 Bad Request] API key not valid.'); });
    const srv = await startServer({ generate });
    try {
      const { status } = await postChat(srv.url, { chatId: 'k', message: 'hi' });
      assert.equal(status, 401);
    } finally { await srv.close(); }
  });

  test('internal error details are not leaked', async () => {
    const generate = fakeGenerator(() => { throw new Error('ECONNRESET at internal.host:443'); });
    const srv = await startServer({ generate });
    try {
      const { status, body } = await postChat(srv.url, { chatId: 'k', message: 'hi' });
      assert.equal(status, 502);
      assert.doesNotMatch(body.error, /internal\.host/);
    } finally { await srv.close(); }
  });
});

describe('security', () => {
  test('security headers are set and X-Powered-By is removed', async () => {
    const srv = await startServer();
    try {
      const res = await fetch(`${srv.url}/api/health`);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
      assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
      assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
      assert.equal(res.headers.get('x-powered-by'), null);
    } finally { await srv.close(); }
  });

  test('chat rate limiter returns 429 with Retry-After', async () => {
    const srv = await startServer({ chatLimiter: createRateLimiter({ windowMs: 60_000, max: 2 }) });
    try {
      assert.equal((await postChat(srv.url, { chatId: 'rl', message: '1' })).status, 200);
      assert.equal((await postChat(srv.url, { chatId: 'rl', message: '2' })).status, 200);
      const third = await postChat(srv.url, { chatId: 'rl', message: '3' });
      assert.equal(third.status, 429);
      assert.ok(Number(third.headers.get('retry-after')) > 0);
      assert.equal(srv.generate.calls.length, 2);
    } finally { await srv.close(); }
  });

  test('CORS allow-list blocks unknown origins', async () => {
    const srv = await startServer({ env: { GEMINI_API_KEY: 'k', CORS_ORIGINS: 'https://good.example' } });
    try {
      const good = await fetch(`${srv.url}/api/health`, { headers: { Origin: 'https://good.example' } });
      assert.equal(good.headers.get('access-control-allow-origin'), 'https://good.example');
      const bad = await fetch(`${srv.url}/api/health`, { headers: { Origin: 'https://evil.example' } });
      assert.equal(bad.headers.get('access-control-allow-origin'), null);
    } finally { await srv.close(); }
  });

  test('oversized JSON body is rejected', async () => {
    const srv = await startServer();
    try {
      const res = await fetch(`${srv.url}/api/chat/reset`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: 'x', pad: 'y'.repeat(40_000) }),
      });
      assert.equal(res.status, 413);
    } finally { await srv.close(); }
  });
});
