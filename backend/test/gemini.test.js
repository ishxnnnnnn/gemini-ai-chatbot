import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGeminiGenerator, isMissingOrPlaceholderApiKey, isRetryableModelError, toClientError,
} from '../services/gemini.js';

function httpError(status, message = `[${status}] error`) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function fakeClient(behaviours) {
  const used = [];
  return {
    used,
    getGenerativeModel({ model, systemInstruction }) {
      return {
        async generateContent({ contents }) {
          used.push({ model, systemInstruction, contents });
          const b = behaviours[model];
          if (b instanceof Error) throw b;
          return { response: { text: () => b } };
        },
      };
    },
  };
}

test('placeholder and empty API keys are detected', () => {
  for (const key of [undefined, null, '', '   ', 'your_gemini_api_key_here', 'PLACEHOLDER', 'changeme']) {
    assert.equal(isMissingOrPlaceholderApiKey(key), true, String(key));
  }
  assert.equal(isMissingOrPlaceholderApiKey('AIzaSyRealLookingKey123'), false);
});

test('retryable errors are recognised', () => {
  assert.ok(isRetryableModelError(httpError(429)));
  assert.ok(isRetryableModelError(httpError(503)));
  assert.ok(isRetryableModelError(httpError(404)));
  assert.ok(isRetryableModelError(new Error('[GoogleGenerativeAI Error]: [503 Service Unavailable] high demand')));
  assert.ok(!isRetryableModelError(httpError(400, 'API key not valid')));
});

test('falls back to the next model on retryable errors', async () => {
  const client = fakeClient({ m1: httpError(503), m2: httpError(429), m3: 'from m3' });
  const generate = createGeminiGenerator({ client, models: ['m1', 'm2', 'm3'] });
  const result = await generate({ systemInstruction: 'sys', contents: [] });
  assert.deepEqual(result, { text: 'from m3', model: 'm3' });
  assert.deepEqual(client.used.map((u) => u.model), ['m1', 'm2', 'm3']);
});

test('stops immediately on a non-retryable error', async () => {
  const client = fakeClient({ m1: httpError(400, 'API key not valid. Please pass a valid API key.'), m2: 'unused' });
  const generate = createGeminiGenerator({ client, models: ['m1', 'm2'] });
  await assert.rejects(generate({ contents: [] }), /API key not valid/);
  assert.equal(client.used.length, 1);
});

test('throws the last error when every model fails', async () => {
  const client = fakeClient({ m1: httpError(503), m2: httpError(429, 'Quota exceeded') });
  const generate = createGeminiGenerator({ client, models: ['m1', 'm2'] });
  await assert.rejects(generate({ contents: [] }), /Quota exceeded/);
});

test('empty model output is treated as an error', async () => {
  const client = fakeClient({ m1: '   ' });
  const generate = createGeminiGenerator({ client, models: ['m1'] });
  await assert.rejects(generate({ contents: [] }), /empty response/);
});

test('passes systemInstruction and contents through to the model', async () => {
  const client = fakeClient({ m1: 'ok' });
  const generate = createGeminiGenerator({ client, models: ['m1'] });
  const contents = [{ role: 'user', parts: [{ text: 'hi' }] }];
  await generate({ systemInstruction: 'be nice', contents });
  assert.equal(client.used[0].systemInstruction, 'be nice');
  assert.deepEqual(client.used[0].contents, contents);
});

test('toClientError maps errors to safe responses', () => {
  assert.equal(toClientError(httpError(400, 'API key not valid')).status, 401);
  const quota = toClientError(httpError(429, 'Quota exceeded. Please retry in 12.5s.'));
  assert.equal(quota.status, 429);
  assert.match(quota.error, /retry in 12.5s/);
  assert.equal(toClientError(httpError(503)).status, 503);
  assert.equal(toClientError(new Error('Gemini returned an empty response (possibly blocked)')).status, 422);
  const generic = toClientError(new Error('secret internal detail'));
  assert.equal(generic.status, 502);
  assert.doesNotMatch(generic.error, /secret/);
});
