import dotenv from 'dotenv';
import dns from 'node:dns';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const configDirectory = path.dirname(fileURLToPath(import.meta.url));
const envFilePath = path.resolve(configDirectory, '../../.env');
const dotenvResult = dotenv.config({ path: envFilePath });
dns.setDefaultResultOrder('ipv4first');

const requiredEnvVars = ['JWT_SECRET'];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    console.warn(`[WARN] Missing environment variable: ${envVar}. Using fallback for development.`);
  }
}

export const env = {
  PORT: process.env.PORT || 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/smartpark_dev',
  JWT_SECRET: process.env.JWT_SECRET || 'super_secret_jwt_key_replace_in_production_min_32_chars_123456',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  AI_PROVIDER: (process.env.AI_PROVIDER || 'gemini').toLowerCase(),
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  GEMINI_API_URL: process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta',
  AI_PROVIDER_URL: process.env.AI_PROVIDER_URL || 'https://api.openai.com/v1/chat/completions',
  AI_PROVIDER_MODEL: process.env.AI_PROVIDER_MODEL || 'gpt-4o-mini',
  AI_PROVIDER_API_KEY: process.env.AI_PROVIDER_API_KEY || '',
  AI_PROVIDER_TIMEOUT_MS: Math.max(1000, Number(process.env.AI_PROVIDER_TIMEOUT_MS || 10000)),
  AI_PROVIDER_RETRY_BASE_MS: Math.max(50, Number(process.env.AI_PROVIDER_RETRY_BASE_MS || 250)),
  AI_REQUEST_TIMEOUT_MS: Math.max(15000, Number(process.env.AI_REQUEST_TIMEOUT_MS || 30000)),
  AI_HISTORY_RETENTION_DAYS: Math.max(1, Number(process.env.AI_HISTORY_RETENTION_DAYS || 180)),
  MONITORING_ENABLED: process.env.MONITORING_ENABLED !== 'false',
  MONITORING_INTERVAL_MS: Math.max(10000, Number(process.env.MONITORING_INTERVAL_MS || 60000)),
  MONITORING_TIMEOUT_MS: Math.max(100, Number(process.env.MONITORING_TIMEOUT_MS || 5000)),
  MONITORING_MIN_SAMPLES: Math.max(1, Number(process.env.MONITORING_MIN_SAMPLES || 10)),
  MONITORING_P95_WARNING_MS: Math.max(1, Number(process.env.MONITORING_P95_WARNING_MS || 1000)),
  MONITORING_P95_CRITICAL_MS: Math.max(1, Number(process.env.MONITORING_P95_CRITICAL_MS || 3000)),
  MONITORING_5XX_RATE_WARNING: Math.min(1, Math.max(0, Number(process.env.MONITORING_5XX_RATE_WARNING || 0.05))),
  MONITORING_5XX_RATE_CRITICAL: Math.min(1, Math.max(0, Number(process.env.MONITORING_5XX_RATE_CRITICAL || 0.2))),
  ADMIN_BOOTSTRAP_EMAIL: process.env.ADMIN_BOOTSTRAP_EMAIL || 'admin@smartpark.hyderabad.gov',
  ADMIN_BOOTSTRAP_PASSWORD: process.env.ADMIN_BOOTSTRAP_PASSWORD || 'AdminSecurePass#2026',
  ADMIN_BOOTSTRAP_NAME: process.env.ADMIN_BOOTSTRAP_NAME || 'SmartPark System Administrator',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || '',
  ADMIN_NAME: process.env.ADMIN_NAME || 'SmartPark System Administrator',
  CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY || ''
};

const placeholderKeyPattern = /^(replace-with|your-|changeme|example|placeholder)/i;
const providerUrlIsValid = (() => {
  try {
    const url = new URL(env.AI_PROVIDER === 'gemini' ? env.GEMINI_API_URL : env.AI_PROVIDER_URL);
    return url.protocol === 'https:' || env.NODE_ENV !== 'production';
  } catch {
    return false;
  }
})();

const providerKey = env.AI_PROVIDER === 'gemini' ? env.GEMINI_API_KEY : env.AI_PROVIDER_API_KEY;
const providerModel = env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL : env.AI_PROVIDER_MODEL;
const supportedProvider = ['gemini', 'openai-compatible'].includes(env.AI_PROVIDER);

export const configurationDiagnostics = {
  envFile: {
    path: envFilePath,
    loaded: !dotenvResult.error,
    error: dotenvResult.error?.code || null
  },
  aiProvider: {
    provider: env.AI_PROVIDER,
    configured: supportedProvider && Boolean(providerKey) && !placeholderKeyPattern.test(providerKey),
    missingVariables: [
      !supportedProvider ? 'AI_PROVIDER' : null,
      env.AI_PROVIDER === 'gemini' && !process.env.GEMINI_API_KEY ? 'GEMINI_API_KEY' : null,
      env.AI_PROVIDER === 'gemini' && !process.env.GEMINI_MODEL ? 'GEMINI_MODEL' : null,
      env.AI_PROVIDER === 'openai-compatible' && !process.env.AI_PROVIDER_URL ? 'AI_PROVIDER_URL' : null,
      env.AI_PROVIDER === 'openai-compatible' && !process.env.AI_PROVIDER_MODEL ? 'AI_PROVIDER_MODEL' : null,
      env.AI_PROVIDER === 'openai-compatible' && !process.env.AI_PROVIDER_API_KEY ? 'AI_PROVIDER_API_KEY' : null
    ].filter(Boolean),
    urlValid: providerUrlIsValid,
    modelConfigured: Boolean(providerModel),
    timeoutMs: env.AI_PROVIDER_TIMEOUT_MS
  },
  monitoring: {
    enabled: env.MONITORING_ENABLED,
    intervalMs: env.MONITORING_INTERVAL_MS
  }
};
