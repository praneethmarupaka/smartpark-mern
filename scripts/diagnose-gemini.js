import dns from 'node:dns';
import { env, configurationDiagnostics } from '../server/src/config/env.js';

dns.setDefaultResultOrder('ipv4first');

const startedAt = Date.now();
const endpoint = `${env.GEMINI_API_URL.replace(/\/$/, '')}/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`;
const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), env.AI_PROVIDER_TIMEOUT_MS);

try {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with hi.' }] }] }),
    signal: controller.signal
  });
  let payload = {};
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  const code = String(payload?.error?.status || payload?.error?.code || 'none')
    .replace(/[^a-zA-Z0-9_.-]/g, '')
    .slice(0, 80) || 'none';
  console.log(JSON.stringify({
    provider: env.AI_PROVIDER,
    model: env.GEMINI_MODEL,
    endpointBase: env.GEMINI_API_URL,
    configured: configurationDiagnostics.aiProvider.configured,
    status: response.status,
    errorCode: code,
    durationMs: Date.now() - startedAt,
    contentPresent: Boolean(payload?.candidates?.[0]?.content?.parts?.length)
  }));
} catch (error) {
  console.log(JSON.stringify({
    provider: env.AI_PROVIDER,
    model: env.GEMINI_MODEL,
    endpointBase: env.GEMINI_API_URL,
    configured: configurationDiagnostics.aiProvider.configured,
    failure: error.name === 'AbortError' ? 'upstream-timeout' : 'network-failure',
    durationMs: Date.now() - startedAt
  }));
} finally {
  clearTimeout(timeout);
}
