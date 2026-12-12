import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChatStore } from '../services/chatStore.js';

function makeStore(opts = {}) {
  let t = 1_000;
  const store = new ChatStore({ sweepIntervalMs: 0, now: () => t, ...opts });
  return { store, advance: (ms) => { t += ms; } };
}

test('getOrCreate creates an empty chat once', () => {
  const { store } = makeStore();
  const a = store.getOrCreate('x');
  const b = store.getOrCreate('x');
  assert.equal(a, b);
  assert.deepEqual(a.messages, []);
  assert.equal(a.documentText, null);
  assert.equal(store.size, 1);
});

test('get does not create a chat', () => {
  const { store } = makeStore();
  assert.equal(store.get('missing'), undefined);
  assert.equal(store.size, 0);
});

test('addTurn stores user and assistant messages in order', () => {
  const { store } = makeStore();
  store.addTurn('x', 'hi', 'hello');
  store.addTurn('x', 'how are you', 'fine');
  assert.deepEqual(store.get('x').messages.map((m) => m.content), ['hi', 'hello', 'how are you', 'fine']);
  assert.deepEqual(store.get('x').messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
});

test('history is bounded to maxMessages, dropping oldest turns', () => {
  const { store } = makeStore({ maxMessages: 4 });
  for (let i = 1; i <= 5; i += 1) store.addTurn('x', `u${i}`, `a${i}`);
  const msgs = store.get('x').messages;
  assert.equal(msgs.length, 4);
  assert.deepEqual(msgs.map((m) => m.content), ['u4', 'a4', 'u5', 'a5']);
});

test('bounded history always starts with a user message even with odd max', () => {
  const { store } = makeStore({ maxMessages: 5 });
  for (let i = 1; i <= 6; i += 1) store.addTurn('x', `u${i}`, `a${i}`);
  const msgs = store.get('x').messages;
  assert.ok(msgs.length <= 5);
  assert.equal(msgs[0].role, 'user');
});

test('least recently used chat is evicted past maxChats', () => {
  const { store } = makeStore({ maxChats: 2 });
  store.getOrCreate('a');
  store.getOrCreate('b');
  store.get('a'); // a is now most recent
  store.getOrCreate('c');
  assert.equal(store.size, 2);
  assert.ok(store.has('a'));
  assert.ok(!store.has('b'));
  assert.ok(store.has('c'));
});

test('sweep removes only idle chats', () => {
  const { store, advance } = makeStore({ ttlMs: 1000 });
  store.getOrCreate('old');
  advance(800);
  store.getOrCreate('new');
  advance(300);
  assert.equal(store.sweep(), 1);
  assert.ok(!store.has('old'));
  assert.ok(store.has('new'));
});

test('activity refreshes the idle timer', () => {
  const { store, advance } = makeStore({ ttlMs: 1000 });
  store.getOrCreate('x');
  advance(900);
  store.addTurn('x', 'q', 'a');
  advance(900);
  assert.equal(store.sweep(), 0);
  assert.ok(store.has('x'));
});

test('reset deletes the chat', () => {
  const { store } = makeStore();
  store.addTurn('x', 'q', 'a');
  assert.equal(store.reset('x'), true);
  assert.ok(!store.has('x'));
});

test('periodic sweep timer runs and can be stopped', async () => {
  let t = 0;
  const store = new ChatStore({ ttlMs: 5, sweepIntervalMs: 10, now: () => t });
  store.getOrCreate('x');
  t = 100;
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(!store.has('x'));
  store.stop();
  assert.equal(store.timer, null);
});
