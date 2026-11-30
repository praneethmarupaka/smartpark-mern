import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { configurationDiagnostics, env } from '../src/config/env.js';
import { callProvider } from '../src/services/adminAssistant.service.js';

describe('AI provider adapter', () => {
  const originalProvider = env.AI_PROVIDER;
  const originalKey = env.GEMINI_API_KEY;
  const originalFetch = global.fetch;
  const originalConfigured = configurationDiagnostics.aiProvider.configured;
  const originalRetryBase = env.AI_PROVIDER_RETRY_BASE_MS;
  const originalTimeout = env.AI_PROVIDER_TIMEOUT_MS;

  after(() => {
    env.AI_PROVIDER = originalProvider;
    env.GEMINI_API_KEY = originalKey;
    configurationDiagnostics.aiProvider.configured = originalConfigured;
    env.AI_PROVIDER_RETRY_BASE_MS = originalRetryBase;
    env.AI_PROVIDER_TIMEOUT_MS = originalTimeout;
    global.fetch = originalFetch;
  });

  test('does not call Gemini when credentials are missing', async () => {
    env.AI_PROVIDER = 'gemini';
    env.GEMINI_API_KEY = '';
    configurationDiagnostics.aiProvider.configured = false;
    let called = false;
    global.fetch = async () => {
      called = true;
      return new Response('{}');
    };
    const result = await callProvider('test question');
    assert.equal(called, false);
    assert.match(result.content, /not configured/i);
  });

  test('parses a successful Gemini response', async () => {
    env.AI_PROVIDER = 'gemini';
    env.GEMINI_API_KEY = 'test-gemini-key';
    configurationDiagnostics.aiProvider.configured = true;
    global.fetch = async (url, options) => {
      assert.match(url, /models\/.+:generateContent$/);
      assert.equal(options.method, 'POST');
      assert.equal(options.headers['x-goog-api-key'], 'test-gemini-key');
      const body = JSON.parse(options.body);
      assert.equal(body.contents[0].role, 'user');
      assert.equal(body.contents[0].parts[0].text, 'test question');
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Verified answer' }] } }] }), { status: 200 });
    };
    const result = await callProvider('test question');
    assert.equal(result.content, 'Verified answer');
  });

  test('surfaces Gemini credentials, quota, model, and request errors safely', async () => {
    env.AI_PROVIDER = 'gemini';
    env.GEMINI_API_KEY = 'test-gemini-key';
    configurationDiagnostics.aiProvider.configured = true;
    for (const [status, body, expected] of [
      [401, 'provider-private-body', /credentials/i],
      [403, 'provider-private-body', /credentials/i],
      [429, JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED' } }), /temporarily unavailable|quota exhausted|quota or rate limit/i],
      [429, 'provider-private-body', /temporarily unavailable|rate limit exceeded|quota or rate limit/i],
      [400, 'provider-private-body', /model and request format/i],
      [404, 'provider-private-body', /model or endpoint/i]
    ]) {
      global.fetch = async () => new Response(body, { status });
      await assert.rejects(callProvider('test question'), (error) => {
        return expected.test(error.message);
      });
    }
  });

  test('surfaces malformed Gemini responses', async () => {
    env.AI_PROVIDER = 'gemini';
    env.GEMINI_API_KEY = 'test-gemini-key';
    configurationDiagnostics.aiProvider.configured = true;
    global.fetch = async () => new Response(JSON.stringify({ candidates: [] }), { status: 200 });
    await assert.rejects(callProvider('test question'), /no assistant content/i);
  });

  test('retries transient provider failures and succeeds without retrying invalid requests', async () => {
    env.AI_PROVIDER = 'gemini';
    env.GEMINI_API_KEY = 'test-gemini-key';
    env.AI_PROVIDER_RETRY_BASE_MS = 50;
    configurationDiagnostics.aiProvider.configured = true;
    let attempts = 0;
    global.fetch = async () => {
      attempts += 1;
      if (attempts === 1) return new Response('{}', { status: 503 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Recovered answer' }] } }] }), { status: 200 });
    };
    const result = await callProvider('test question');
    assert.equal(result.content, 'Recovered answer');
    assert.equal(attempts, 2);

    attempts = 0;
    global.fetch = async () => {
      attempts += 1;
      return new Response('{}', { status: 403 });
    };
    await assert.rejects(callProvider('test question'), /credentials/i);
    assert.equal(attempts, 1);
  });

  test('does not retry an exhausted daily quota response', async () => {
    env.AI_PROVIDER = 'gemini';
    env.GEMINI_API_KEY = 'test-gemini-key';
    env.AI_PROVIDER_RETRY_BASE_MS = 50;
    configurationDiagnostics.aiProvider.configured = true;
    let attempts = 0;
    global.fetch = async () => {
      attempts += 1;
      return new Response(JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED', message: 'daily quota exceeded' } }), { status: 429 });
    };
    await assert.rejects(callProvider('test question'), /quota or rate limit|quota exhausted/i);
    assert.equal(attempts, 1);
  });

  test('returns a friendly error after two exhausted transient attempts', async () => {
    env.AI_PROVIDER = 'gemini';
    env.GEMINI_API_KEY = 'test-gemini-key';
    env.AI_PROVIDER_RETRY_BASE_MS = 50;
    configurationDiagnostics.aiProvider.configured = true;
    let attempts = 0;
    global.fetch = async () => {
      attempts += 1;
      return new Response(JSON.stringify({ error: { status: 'UNAVAILABLE', message: 'temporary provider outage' } }), { status: 503 });
    };
    await assert.rejects(callProvider('test question'), (error) => {
      assert.equal(error.statusCode, 503);
      return /temporarily unavailable/i.test(error.message);
    });
    assert.equal(attempts, 2);
  });

  test('retries one transient network failure, but does not retry an invalid model response', async () => {
    env.AI_PROVIDER = 'gemini';
    env.GEMINI_API_KEY = 'test-gemini-key';
    env.AI_PROVIDER_RETRY_BASE_MS = 50;
    configurationDiagnostics.aiProvider.configured = true;
    let attempts = 0;
    global.fetch = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('connection reset');
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Recovered network answer' }] } }] }), { status: 200 });
    };
    const result = await callProvider('test question');
    assert.equal(result.content, 'Recovered network answer');
    assert.equal(attempts, 2);

    attempts = 0;
    global.fetch = async () => {
      attempts += 1;
      return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 });
    };
    await assert.rejects(callProvider('test question'), /model or endpoint/i);
    assert.equal(attempts, 1);
  });

  test('stops a request that exceeds the provider timeout', async () => {
    env.AI_PROVIDER = 'gemini';
    env.GEMINI_API_KEY = 'test-gemini-key';
    env.AI_PROVIDER_TIMEOUT_MS = 1000;
    configurationDiagnostics.aiProvider.configured = true;
    global.fetch = (_url, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      });
    });
    await assert.rejects(callProvider('test question'), (error) => {
      assert.equal(error.statusCode, 504);
      return /timed out/i.test(error.message);
    });
  });
});
