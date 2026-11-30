import app from './app.js';
import { configurationDiagnostics, env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { startMonitoringWorker, stopMonitoringWorker } from './services/monitoring.service.js';

const startServer = async () => {
  try {
    console.log(
      `[SmartPark Config] AI provider=${configurationDiagnostics.aiProvider.provider} configured=${configurationDiagnostics.aiProvider.configured} ` +
      `urlValid=${configurationDiagnostics.aiProvider.urlValid} ` +
      `modelConfigured=${configurationDiagnostics.aiProvider.modelConfigured} ` +
      `model=${env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL : env.AI_PROVIDER_MODEL} ` +
      `upstreamTimeoutMs=${env.AI_PROVIDER_TIMEOUT_MS} overallTimeoutMs=${env.AI_REQUEST_TIMEOUT_MS} ` +
      `missing=${configurationDiagnostics.aiProvider.missingVariables.join(',') || 'none'}`
    );
    console.log(
      `[SmartPark Config] Monitoring enabled=${configurationDiagnostics.monitoring.enabled} ` +
      `intervalMs=${configurationDiagnostics.monitoring.intervalMs}`
    );
    await connectDB();
    startMonitoringWorker();

    const server = app.listen(env.PORT, () => {
      console.log(`[SmartPark Server] Running on http://localhost:${env.PORT} in ${env.NODE_ENV} mode`);
    });
    server.requestTimeout = env.AI_REQUEST_TIMEOUT_MS;
    server.headersTimeout = env.AI_REQUEST_TIMEOUT_MS + 1000;

    const shutdown = async (signal) => {
      console.log(`\n[${signal}] Received. Shutting down gracefully...`);
      server.close(async () => {
        stopMonitoringWorker();
        await disconnectDB();
        console.log('[SmartPark Server] Closed.');
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    console.error('[Startup Error]:', error);
    process.exit(1);
  }
};

startServer();
