import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  selectHistory, buildContents, buildSystemInstruction, isValidChatId,
} from '../controllers/chatController.js';
import { createRateLimiter, corsOptionsFrom } from '../middleware/security.js';

const turn = (u, a) => [{ role: 'user', content: u }, { role: 'assistant', content: a }];

test('isValidChatId accepts generated ids and rejects junk', () => {
  assert.ok(isValidChatId('lx3k2abc_9-Z'));
  for (const bad of ['', 'a b', '../x', 'x'.repeat(65), 42, null, undefined]) {
    assert.ok(!isValidChatId(bad), String(bad));
  }
});

test('selectHistory keeps everything under budget', () => {
  const msgs = [...turn('a', 'b'), ...turn('c', 'd')];
  assert.deepEqual(selectHistory(msgs, 1000), msgs);
});

test('selectHistory drops oldest messages over budget and starts with user', () => {
  const msgs = [...turn('x'.repeat(50), 'y'.repeat(50)), ...turn('q', 'r')];
  const out = selectHistory(msgs, 60);
  assert.deepEqual(out.map((m) => m.content), ['q', 'r']);
});

test('selectHistory never starts with an assistant message', () => {
  const msgs = [...turn('u'.repeat(10), 'a'), ...turn('u2', 'a2')];
  const out = selectHistory(msgs, 6);
  assert.equal(out[0]?.role ?? 'user', 'user');
});

test('buildContents maps roles to Gemini user/model', () => {
  const chat = { messages: turn('hi', 'hello'), imageData: null };
  const contents = buildContents(chat, 'next');
  assert.deepEqual(contents.map((c) => c.role), ['user', 'model', 'user']);
  assert.equal(contents.at(-1).parts.length, 1);
});

test('buildContents attaches the active image to the newest user turn only', () => {
  const chat = { messages: turn('hi', 'hello'), imageData: { data: 'AAA', mimeType: 'image/png' } };
  const contents = buildContents(chat, 'what is it');
  assert.equal(contents[0].parts.length, 1);
  assert.deepEqual(contents.at(-1).parts[1], { inlineData: { data: 'AAA', mimeType: 'image/png' } });
});

test('system instruction includes date and document context', () => {
  const sys = buildSystemInstruction(
    { documentText: 'DOC BODY', documentName: 'f.txt', documentTruncated: true, imageData: null },
    new Date('2026-01-15T06:30:00Z'),
  );
  assert.match(sys, /January 15, 2026/);
  assert.match(sys, /<document>\nDOC BODY\n<\/document>/);
  assert.match(sys, /first part of the document/);
  assert.match(sys, /No image has been uploaded/);
});

test('system instruction says when nothing is uploaded', () => {
  const sys = buildSystemInstruction({ documentText: null, imageData: { data: 'x' } });
  assert.match(sys, /No document has been uploaded/);
  assert.doesNotMatch(sys, /No image has been uploaded/);
});

test('rate limiter resets after the window', () => {
  let t = 0;
  const limiter = createRateLimiter({ windowMs: 1000, max: 1, now: () => t });
  const run = () => {
    let status = 200;
    const res = { setHeader() {}, status(s) { status = s; return { json() {} }; } };
    limiter({ ip: '1.1.1.1' }, res, () => {});
    return status;
  };
  assert.equal(run(), 200);
  assert.equal(run(), 429);
  t = 1500;
  assert.equal(run(), 200);
});

test('rate limiter tracks clients separately and cleans up', () => {
  let t = 0;
  const limiter = createRateLimiter({ windowMs: 1000, max: 1, now: () => t });
  const res = { setHeader() {}, status() { return { json() {} }; } };
  limiter({ ip: 'a' }, res, () => {});
  limiter({ ip: 'b' }, res, () => {});
  assert.equal(limiter.size(), 2);
  t = 5000;
  limiter({ ip: 'c' }, res, () => {});
  assert.equal(limiter.size(), 1);
});

test('corsOptionsFrom: empty allows all, list restricts', () => {
  assert.deepEqual(corsOptionsFrom(''), { origin: true });
  const opts = corsOptionsFrom('https://a.com/, https://b.com');
  const check = (o) => new Promise((r) => opts.origin(o, (_, ok) => r(ok)));
  return Promise.all([
    check('https://a.com').then((ok) => assert.equal(ok, true)),
    check('https://c.com').then((ok) => assert.equal(ok, false)),
    check(undefined).then((ok) => assert.equal(ok, true)),
  ]);
});
