import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.model.js';
import { MonitoringSnapshot } from '../src/models/MonitoringSnapshot.model.js';
import { SystemAlert } from '../src/models/SystemAlert.model.js';
import { collectSnapshot, getMonitoringSummary, isMonitoringWorkerRunning, recordRequest, startMonitoringWorker, stopMonitoringWorker } from '../src/services/monitoring.service.js';

describe('Admin monitoring API', () => {
  let adminToken;
  let userToken;

  before(async () => {
    if (mongoose.connection.readyState === 0) await mongoose.connect(env.MONGODB_URI);
    const admin = await User.findOne({ role: 'ADMIN', status: 'ACTIVE' });
    const user = await User.findOne({ role: 'USER', status: 'ACTIVE' });
    assert.ok(admin);
    assert.ok(user);
    adminToken = jwt.sign({ id: admin._id, role: 'ADMIN' }, env.JWT_SECRET, { expiresIn: '1h' });
    userToken = jwt.sign({ id: user._id, role: 'USER' }, env.JWT_SECRET, { expiresIn: '1h' });
  });

  after(async () => {
    stopMonitoringWorker();
    await MonitoringSnapshot.deleteMany({});
    await SystemAlert.deleteMany({});
    await mongoose.connection.close();
  });

  test('requires ADMIN access for monitoring overview', async () => {
    const response = await request(app)
      .get('/api/admin/monitoring')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(response.status, 403);
  });

  test('requires ADMIN access for monitoring summary', async () => {
    const response = await request(app)
      .get('/api/admin/monitoring/summary')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(response.status, 403);
  });

  test('marks metrics unavailable when no snapshot exists', async () => {
    await MonitoringSnapshot.deleteMany({});
    const summary = await getMonitoringSummary();
    assert.equal(summary.metrics.requestCount.available, false);
    assert.equal(summary.metrics.p95LatencyMs.available, false);
    assert.equal(summary.metrics.database.status, 'UNAVAILABLE');
    assert.equal(summary.trend.available, false);
  });

  test('returns measured monitoring overview without claiming unsupported telemetry', async () => {
    const response = await request(app)
      .get('/api/admin/monitoring')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(response.status, 200);
    assert.ok(['HEALTHY', 'WARNING', 'CRITICAL', 'UNKNOWN'].includes(response.body.data.overview.health));
    assert.equal(typeof response.body.data.overview.provider.configured, 'boolean');
    assert.ok(Array.isArray(response.body.data.overview.limitations));
  });

  test('validates monitoring snapshot limits', async () => {
    const response = await request(app)
      .get('/api/admin/monitoring/snapshots?limit=101')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(response.status, 400);
  });

  test('collects and persists a real process/database monitoring snapshot', async () => {
    const snapshot = await collectSnapshot();
    assert.ok(snapshot.capturedAt instanceof Date);
    assert.equal(typeof snapshot.memory.heapUsedBytes, 'number');
    assert.ok(['UP', 'DOWN', 'UNKNOWN'].includes(snapshot.database.status));
    assert.equal(typeof snapshot.coverageReason, 'string');
    const persisted = await MonitoringSnapshot.findOne({ capturedAt: snapshot.capturedAt }).lean();
    assert.ok(persisted);
  });

  test('counts completed assistant API requests in the same application telemetry window', async () => {
    await collectSnapshot();
    const response = await request(app)
      .get('/api/health');
    assert.equal(response.status, 200);
    const snapshot = await collectSnapshot();
    assert.ok(snapshot.requestCount >= 1);
    assert.equal(snapshot.coverage, 'MEASURED');
    assert.equal(snapshot.latency.p95Ms !== null, true);
  });

  test('creates a persistent latency alert from measured request data', async () => {
    for (let index = 0; index < env.MONITORING_MIN_SAMPLES; index += 1) {
      recordRequest({ method: 'GET', route: '/api/health', statusCode: 200, durationMs: env.MONITORING_P95_CRITICAL_MS + 1 });
    }
    await collectSnapshot();
    const alert = await SystemAlert.findOne({ fingerprint: 'api-latency-p95' }).lean();
    assert.ok(alert);
    assert.equal(alert.severity, 'CRITICAL');
    assert.equal(alert.status, 'NEW');
  });

  test('reports measured 5xx rate and threshold alert', async () => {
    for (let index = 0; index < env.MONITORING_MIN_SAMPLES; index += 1) {
      recordRequest({ method: 'GET', route: '/api/failure', statusCode: index < env.MONITORING_MIN_SAMPLES / 2 ? 500 : 200, durationMs: 10 });
    }
    const snapshot = await collectSnapshot();
    assert.equal(snapshot.serverErrorCount, Math.ceil(env.MONITORING_MIN_SAMPLES / 2));
    assert.equal(snapshot.requestCount, env.MONITORING_MIN_SAMPLES);
    const summary = await getMonitoringSummary();
    assert.equal(summary.metrics.http5xxRate.value, snapshot.serverErrorCount / snapshot.requestCount);
    const alert = await SystemAlert.findOne({ fingerprint: 'api-5xx-rate' }).lean();
    assert.equal(alert.severity, 'CRITICAL');
  });

  test('calculates p95 from the complete request window and leaves zero-request latency unavailable', async () => {
    for (const durationMs of [10, 20, 30, 40, 100]) {
      recordRequest({ method: 'GET', route: '/api/test', statusCode: 200, durationMs });
    }
    const measured = await collectSnapshot();
    assert.equal(measured.requestCount, 5);
    assert.equal(measured.latency.p95Ms, 100);

    const empty = await collectSnapshot();
    assert.equal(empty.requestCount, 0);
    assert.equal(empty.latency.p95Ms, null);
    assert.equal(empty.latency.p50Ms, null);
  });

  test('starts and stops the monitoring worker timer outside test mode', () => {
    const originalNodeEnv = env.NODE_ENV;
    const originalEnabled = env.MONITORING_ENABLED;
    env.NODE_ENV = 'development';
    env.MONITORING_ENABLED = true;
    startMonitoringWorker();
    assert.equal(isMonitoringWorkerRunning(), true);
    stopMonitoringWorker();
    assert.equal(isMonitoringWorkerRunning(), false);
    env.NODE_ENV = originalNodeEnv;
    env.MONITORING_ENABLED = originalEnabled;
  });
});
