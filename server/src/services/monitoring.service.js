import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { MonitoringSnapshot } from '../models/MonitoringSnapshot.model.js';
import { SystemAlert } from '../models/SystemAlert.model.js';
import { MonitoringLease } from '../models/MonitoringLease.model.js';

const requestState = {
  requests: []
};
const workerId = crypto.randomUUID();
let intervalHandle = null;
let lastCpu = process.cpuUsage();
let lastCpuAt = process.hrtime.bigint();

const percentile = (values, fraction) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)]);
};

export const recordRequest = ({ method, route, statusCode, durationMs }) => {
  if (!Number.isFinite(durationMs) || durationMs < 0) return;
  requestState.requests.push({ method, route: route || 'unmatched', statusCode, durationMs });
};

const takeRequestWindow = () => {
  const requests = requestState.requests;
  requestState.requests = [];
  return {
    count: requests.length,
    errors: requests.filter((request) => request.statusCode >= 400).length,
    serverErrors: requests.filter((request) => request.statusCode >= 500).length,
    timeouts: requests.filter((request) => request.durationMs >= env.MONITORING_TIMEOUT_MS).length,
    durations: requests.map((request) => request.durationMs)
  };
};

const collectDatabase = async () => {
  if (mongoose.connection.readyState !== 1) return { status: 'DOWN', pingMs: null };
  const started = Date.now();
  try {
    await mongoose.connection.db.command({ ping: 1 });
    return { status: 'UP', pingMs: Date.now() - started };
  } catch {
    return { status: 'DOWN', pingMs: null };
  }
};

const collectCpu = () => {
  const now = process.hrtime.bigint();
  const usage = process.cpuUsage();
  const elapsedMicros = Number(now - lastCpuAt) / 1000;
  const result = {
    userMicros: Math.max(0, usage.user - lastCpu.user),
    systemMicros: Math.max(0, usage.system - lastCpu.system),
    utilizationPercent: elapsedMicros > 0 ? Math.min(100, ((usage.user - lastCpu.user + usage.system - lastCpu.system) / elapsedMicros) * 100) : null
  };
  lastCpu = usage;
  lastCpuAt = now;
  return result;
};

export const collectSnapshot = async () => {
  const window = takeRequestWindow();
  const database = await collectDatabase();
  const memory = process.memoryUsage();
  const cpu = collectCpu();
  const coverage = window.count > 0 && database.status === 'UP' ? 'MEASURED' : database.status === 'UP' ? 'PARTIAL' : 'UNKNOWN';
  const snapshot = {
    capturedAt: new Date(),
    requestCount: window.count,
    errorCount: window.errors,
    serverErrorCount: window.serverErrors,
    timeoutCount: window.timeouts,
    latency: {
      p50Ms: percentile(window.durations, 0.5),
      p95Ms: percentile(window.durations, 0.95),
      p99Ms: percentile(window.durations, 0.99)
    },
    memory: { rssBytes: memory.rss, heapUsedBytes: memory.heapUsed, heapTotalBytes: memory.heapTotal },
    cpu: { userMicros: cpu.userMicros, systemMicros: cpu.systemMicros, utilizationPercent: cpu.utilizationPercent },
    database,
    coverage,
    coverageReason: coverage === 'MEASURED'
      ? 'Completed API requests and the database health check were observed in this window.'
      : coverage === 'PARTIAL'
        ? 'The database health check succeeded, but no completed application requests were observed before the window was collected.'
        : 'The database health check was unavailable, so request telemetry cannot establish overall system coverage.'
  };
  if (mongoose.connection.readyState === 1) await MonitoringSnapshot.create(snapshot);
  await evaluateAlerts(snapshot);
  return snapshot;
};

const createOrRefreshAlert = async (definition, snapshot) => {
  if (mongoose.connection.readyState !== 1) return;
  const now = new Date();
  const existing = await SystemAlert.findOne({ fingerprint: definition.fingerprint, status: { $nin: ['RESOLVED', 'DISMISSED'] } });
  if (existing) {
    existing.lastSeenAt = now;
    existing.evidence = definition.evidence;
    await existing.save();
    return;
  }
  await SystemAlert.create({ ...definition, evidence: definition.evidence, firstSeenAt: now, lastSeenAt: now });
};

const evaluateAlerts = async (snapshot) => {
  const alerts = [];
  if (snapshot.database.status === 'DOWN') {
    alerts.push({
      fingerprint: 'database-down',
      severity: 'CRITICAL',
      component: 'MongoDB',
      title: 'Database connectivity unavailable',
      message: 'The monitoring check could not reach MongoDB.',
      evidence: { capturedAt: snapshot.capturedAt, status: snapshot.database.status },
      recommendation: 'Verify MongoDB availability and connection configuration before changing application capacity.',
      confidence: 0.98
    });
  }
  if (snapshot.requestCount >= env.MONITORING_MIN_SAMPLES && snapshot.latency.p95Ms >= env.MONITORING_P95_WARNING_MS) {
    const severity = snapshot.latency.p95Ms >= env.MONITORING_P95_CRITICAL_MS ? 'CRITICAL' : 'WARNING';
    alerts.push({
      fingerprint: 'api-latency-p95',
      severity,
      component: 'HTTP API',
      title: `API p95 latency is ${severity.toLowerCase()}`,
      message: `p95 latency reached ${snapshot.latency.p95Ms} ms during the latest monitoring window.`,
      evidence: { requestCount: snapshot.requestCount, p95Ms: snapshot.latency.p95Ms, capturedAt: snapshot.capturedAt },
      recommendation: 'Inspect endpoint-level timings and database operations before increasing infrastructure capacity.',
      confidence: 0.85
    });
  }
  if (snapshot.requestCount >= env.MONITORING_MIN_SAMPLES && snapshot.serverErrorCount / snapshot.requestCount >= env.MONITORING_5XX_RATE_WARNING) {
    alerts.push({
      fingerprint: 'api-5xx-rate',
      severity: snapshot.serverErrorCount / snapshot.requestCount >= env.MONITORING_5XX_RATE_CRITICAL ? 'CRITICAL' : 'WARNING',
      component: 'HTTP API',
      title: 'HTTP 5xx error rate is elevated',
      message: `${snapshot.serverErrorCount} server errors occurred across ${snapshot.requestCount} requests.`,
      evidence: { requestCount: snapshot.requestCount, serverErrorCount: snapshot.serverErrorCount, capturedAt: snapshot.capturedAt },
      recommendation: 'Review recent server errors and dependency health. Do not assume scaling will fix an application error.',
      confidence: 0.9
    });
  }
  const fingerprints = alerts.map((definition) => definition.fingerprint);
  if (mongoose.connection.readyState === 1) {
    await SystemAlert.updateMany(
      {
        fingerprint: fingerprints.length
          ? { $in: ['database-down', 'api-latency-p95', 'api-5xx-rate'], $nin: fingerprints }
          : { $in: ['database-down', 'api-latency-p95', 'api-5xx-rate'] },
        status: { $nin: ['RESOLVED', 'DISMISSED'] }
      },
      { $set: { status: 'RESOLVED', resolvedAt: new Date() } }
    );
  }
  for (const definition of alerts) await createOrRefreshAlert(definition, snapshot);
  return alerts;
};

export const getMonitoringOverview = async () => {
  const [latest, alerts] = await Promise.all([
    MonitoringSnapshot.findOne().sort({ capturedAt: -1 }).lean(),
    SystemAlert.find({ status: { $nin: ['RESOLVED', 'DISMISSED'] } }).sort({ severity: -1, lastSeenAt: -1 }).limit(20).lean()
  ]);
  const providerConfigured = Boolean(env.AI_PROVIDER === 'gemini' ? env.GEMINI_API_KEY : env.AI_PROVIDER_API_KEY);
  const health = !latest ? 'UNKNOWN' : latest.database.status === 'DOWN' ? 'CRITICAL' : alerts.some((alert) => alert.severity === 'CRITICAL') ? 'CRITICAL' : alerts.length ? 'WARNING' : latest.coverage === 'MEASURED' && latest.requestCount > 0 ? 'HEALTHY' : 'UNKNOWN';
  const healthReason = !latest
    ? 'No persisted monitoring snapshot is available.'
    : latest.database.status === 'DOWN'
      ? 'The latest database health check failed.'
      : health === 'UNKNOWN'
        ? latest.coverageReason
        : 'The latest window contains measured application requests, a database check, and no active threshold alert.';
  const capacityAdvisor = latest
    ? {
        conclusion: latest.latency.p95Ms == null ? 'INSUFFICIENT_DATA' : latest.latency.p95Ms >= env.MONITORING_P95_WARNING_MS ? 'INVESTIGATE_BEFORE_SCALING' : 'NO_SCALING_SIGNAL',
        reasoning: latest.latency.p95Ms == null
          ? 'There are not enough measured request samples to assess latency capacity.'
          : `The latest measured p95 latency is ${latest.latency.p95Ms} ms across ${latest.requestCount} requests.`,
        evidence: { capturedAt: latest.capturedAt, requestCount: latest.requestCount, p95Ms: latest.latency.p95Ms },
        limitations: 'A safe capacity limit cannot be estimated without load-test results and host-level resource limits.'
      }
    : { conclusion: 'INSUFFICIENT_DATA', reasoning: 'No persisted monitoring snapshot is available.', evidence: {}, limitations: 'Run the backend monitoring worker and collect load-test results before making a scaling decision.' };
  return {
    health,
    healthReason,
    latest,
    alerts,
    capacityAdvisor,
    provider: {
      configured: providerConfigured,
      provider: env.AI_PROVIDER,
      model: env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL : env.AI_PROVIDER_MODEL,
      url: env.AI_PROVIDER === 'gemini' ? env.GEMINI_API_URL : env.AI_PROVIDER_URL
    },
    limitations: ['Host-level CPU and memory limits are not available unless supplied by the hosting provider.', 'Deployment history, external monitoring, and slow-query telemetry are not configured.', 'Assistant requests are included in application telemetry when they complete before the snapshot window is collected.']
  };
};

const metric = (value, available = value !== null && value !== undefined) => ({
  value: available ? value : null,
  available
});

export const getMonitoringSummary = async () => {
  const [snapshots, activeAlerts] = await Promise.all([
    MonitoringSnapshot.find()
      .sort({ capturedAt: -1 })
      .limit(5)
      .select('capturedAt requestCount serverErrorCount timeoutCount latency memory cpu database coverage coverageReason')
      .lean(),
    SystemAlert.find({ status: { $nin: ['RESOLVED', 'DISMISSED'] } })
      .sort({ severity: -1, lastSeenAt: -1 })
      .limit(20)
      .select('fingerprint severity status component title message evidence recommendation confidence firstSeenAt lastSeenAt')
      .lean()
  ]);
  const latest = snapshots[0];
  if (!latest) {
    return {
        capturedAt: null,
        metrics: {
          requestCount: metric(null, false),
          p95LatencyMs: metric(null, false),
          http5xxRate: metric(null, false),
          coverage: { status: 'UNKNOWN', reason: 'No persisted monitoring snapshot is available.' },
          database: { status: 'UNAVAILABLE', pingMs: metric(null, false) },
          processMemory: { rssBytes: metric(null, false), heapUsedBytes: metric(null, false), heapTotalBytes: metric(null, false) },
          processCpu: { utilizationPercent: metric(null, false) }
        },
        trend: { available: false, sustainedLatencyWarning: false, sustained5xxWarning: false, samples: 0 },
        telemetry: {
          assistantRequestsIncluded: true,
          explanation: 'Assistant requests use the same application middleware as other API requests, but no completed request has been observed in a persisted window yet.'
        },
        recommendations: ['Collect monitoring snapshots before making a scaling decision.'],
        activeAlerts,
        limitations: ['Host-level CPU and memory metrics are unavailable; only backend process metrics are collected.']
      };
  }

  const recent = snapshots.filter((snapshot) => snapshot.requestCount > 0);
    const p95Values = recent.map((snapshot) => snapshot.latency?.p95Ms).filter((value) => value !== null && value !== undefined);
    const errorRates = recent.map((snapshot) => snapshot.requestCount ? snapshot.serverErrorCount / snapshot.requestCount : null).filter((value) => value !== null);
    const sustainedLatencyWarning = p95Values.length >= 2 && p95Values.slice(0, 2).every((value) => value >= env.MONITORING_P95_WARNING_MS);
    const sustained5xxWarning = errorRates.length >= 2 && errorRates.slice(0, 2).every((value) => value >= env.MONITORING_5XX_RATE_WARNING);
    const latest5xxRate = latest.requestCount ? latest.serverErrorCount / latest.requestCount : null;
    const recommendations = [];
    if (latest.latency?.p95Ms === null || latest.latency?.p95Ms === undefined) recommendations.push('Insufficient request samples for a latency-based scaling recommendation.');
    else if (sustainedLatencyWarning) recommendations.push('Investigate endpoint and database timings before scaling; elevated p95 latency persisted across measured windows.');
    else recommendations.push('No sustained latency scaling signal is present in the available windows.');
    if (sustained5xxWarning) recommendations.push('Investigate application and dependency errors; scaling alone may not resolve the sustained 5xx rate.');

  return {
      capturedAt: latest.capturedAt,
      metrics: {
        requestCount: metric(latest.requestCount),
        p95LatencyMs: metric(latest.latency?.p95Ms),
        http5xxRate: metric(latest5xxRate),
        coverage: {
          status: latest.coverage,
          reason: latest.coverageReason || 'The persisted snapshot did not include a coverage explanation.'
        },
        database: { status: latest.database?.status || 'UNAVAILABLE', pingMs: metric(latest.database?.pingMs) },
        processMemory: {
          rssBytes: metric(latest.memory?.rssBytes),
          heapUsedBytes: metric(latest.memory?.heapUsedBytes),
          heapTotalBytes: metric(latest.memory?.heapTotalBytes)
        },
        processCpu: { utilizationPercent: metric(latest.cpu?.utilizationPercent) }
      },
      trend: {
        available: recent.length > 0,
        sustainedLatencyWarning,
        sustained5xxWarning,
        samples: recent.length,
        windowTimestamps: recent.map((snapshot) => snapshot.capturedAt)
      },
      telemetry: {
        assistantRequestsIncluded: true,
        explanation: 'Assistant requests use the same application middleware as other API requests. Counts and latency samples include them only when they complete before the snapshot is collected.',
        latestCoverage: latest.coverage,
        latestCoverageReason: latest.coverageReason
      },
      recommendations,
      activeAlerts,
      incidentGuidance: [
        'HTTP 429 metrics describe SmartPark responses and do not prove a Gemini quota or rate-limit event.',
        'Gemini provider failures are only verified when provider error evidence is present in an assistant incident or backend logs.',
        'Host capacity and infrastructure limits are unavailable from process metrics alone.'
      ],
      limitations: ['Host-level CPU and memory metrics are unavailable; only backend process metrics are collected.']
  };
};

export const listSnapshots = (limit = 30) => MonitoringSnapshot.find().sort({ capturedAt: -1 }).limit(Math.min(100, Math.max(1, limit))).lean();

export const updateAlertStatus = async ({ id, status, userId }) => SystemAlert.findByIdAndUpdate(id, { status, updatedBy: userId, resolvedAt: ['RESOLVED', 'DISMISSED'].includes(status) ? new Date() : null }, { new: true }).lean();

export const startMonitoringWorker = () => {
  if (intervalHandle || env.NODE_ENV === 'test' || !env.MONITORING_ENABLED) return;
  const run = async () => {
    if (mongoose.connection.readyState !== 1) return;
    const now = new Date();
    try {
      const lease = await MonitoringLease.findOneAndUpdate(
        { _id: 'monitoring-worker', $or: [{ expiresAt: { $lte: now } }, { owner: workerId }] },
        { owner: workerId, expiresAt: new Date(now.getTime() + env.MONITORING_INTERVAL_MS * 2) },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ).lean();
      if (lease?.owner === workerId) await collectSnapshot();
    } catch (error) {
      if (error.code !== 11000) console.error('[Monitoring Error]:', error.message);
    }
  };
  run();
  intervalHandle = setInterval(() => run(), env.MONITORING_INTERVAL_MS);
  intervalHandle.unref?.();
};

export const stopMonitoringWorker = () => {
  if (intervalHandle) clearInterval(intervalHandle);
  intervalHandle = null;
};

export const isMonitoringWorkerRunning = () => Boolean(intervalHandle);
