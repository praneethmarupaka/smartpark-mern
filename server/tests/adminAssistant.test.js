import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { configurationDiagnostics, env } from '../src/config/env.js';
import { User } from '../src/models/User.model.js';
import { AdminConversation } from '../src/models/AdminConversation.model.js';
import { SystemAlert } from '../src/models/SystemAlert.model.js';
import { answerAdminQuestion } from '../src/services/adminAssistant.service.js';
import { collectSnapshot } from '../src/services/monitoring.service.js';

describe('Admin assistant history API', () => {
  let admin;
  let otherUser;
  let secondAdmin;
  let adminToken;
  let userToken;
  let conversationId;
  let originalFetch;

  before(async () => {
    originalFetch = global.fetch;
    global.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Verified test answer' }] } }]
    }), { status: 200 });
    if (mongoose.connection.readyState === 0) await mongoose.connect(env.MONGODB_URI);
    admin = await User.findOne({ role: 'ADMIN', status: 'ACTIVE' });
    otherUser = await User.findOne({ role: 'USER', status: 'ACTIVE' });
    assert.ok(admin, 'an active admin is required for this integration test');
    assert.ok(otherUser, 'an active user is required for this integration test');
    adminToken = jwt.sign({ id: admin._id, role: 'ADMIN' }, env.JWT_SECRET, { expiresIn: '1h' });
    userToken = jwt.sign({ id: otherUser._id, role: 'USER' }, env.JWT_SECRET, { expiresIn: '1h' });
    secondAdmin = await User.create({
      name: 'Assistant Isolation Admin',
      email: `assistant-isolation-${Date.now()}@smartpark.test`,
      passwordHash: 'test-only-hash',
      role: 'ADMIN',
      status: 'ACTIVE'
    });
  });

  after(async () => {
    global.fetch = originalFetch;
    if (conversationId) await AdminConversation.deleteOne({ _id: conversationId });
    if (secondAdmin) await User.deleteOne({ _id: secondAdmin._id });
    await mongoose.connection.close();
  });

  test('requires ADMIN role for assistant history', async () => {
    const response = await request(app)
      .get('/api/admin/assistant/conversations')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(response.status, 403);
  });

  test('creates, continues, lists, renames, and deletes an owned conversation', async () => {
    const created = await request(app)
      .post('/api/admin/assistant/conversations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Incident follow-up' });
    assert.equal(created.status, 201);
    conversationId = created.body.data.conversation._id;

    const asked = await request(app)
      .post(`/api/admin/assistant/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Did we fix the previous deployment issue?' });
    assert.equal(asked.status, 200);
    assert.equal(asked.body.data.conversation.messages.length, 2);

    const listed = await request(app)
      .get('/api/admin/assistant/conversations?limit=5')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(listed.status, 200);
    assert.ok(listed.body.data.conversations.some((item) => item._id === conversationId));

    const renamed = await request(app)
      .patch(`/api/admin/assistant/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Deployment incident review' });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.data.conversation.title, 'Deployment incident review');

    const deleted = await request(app)
      .delete(`/api/admin/assistant/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(deleted.status, 200);
    conversationId = null;
  });

  test('does not allow another administrator identity to access a conversation', async () => {
    const created = await AdminConversation.create({
      owner: admin._id,
      title: 'Private',
      expiresAt: new Date(Date.now() + 86400000)
    });
    const response = await request(app)
      .get(`/api/admin/assistant/conversations/${created._id}`)
      .set('Authorization', `Bearer ${jwt.sign({ id: secondAdmin._id, role: 'ADMIN' }, env.JWT_SECRET, { expiresIn: '1h' })}`);
    assert.equal(response.status, 404);
    await AdminConversation.deleteOne({ _id: created._id });
  });

  test('includes relevant prior conversation context in a provider request', async () => {
    const previous = await AdminConversation.create({
      owner: admin._id,
      title: 'Latency decision',
      messages: [
        { role: 'user', content: 'What should we do about rising API latency?' },
        { role: 'assistant', content: 'Inspect p95 endpoint timing and database operations before scaling.' }
      ],
      expiresAt: new Date(Date.now() + 86400000)
    });
    const current = await AdminConversation.create({
      owner: admin._id,
      title: 'Follow-up',
      expiresAt: new Date(Date.now() + 86400000)
    });
    const originalProvider = env.AI_PROVIDER;
    const originalKey = env.GEMINI_API_KEY;
    const originalConfigured = configurationDiagnostics.aiProvider.configured;
    const originalFetch = global.fetch;
    let requestBody = '';
    env.AI_PROVIDER = 'gemini';
    env.GEMINI_API_KEY = 'test-gemini-key';
    configurationDiagnostics.aiProvider.configured = true;
    global.fetch = async (_url, options) => {
      requestBody = options.body;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Follow-up answer' }] } }] }), { status: 200 });
    };
    await SystemAlert.create({
      fingerprint: 'assistant-monitoring-test',
      severity: 'CRITICAL',
      status: 'NEW',
      component: 'HTTP API',
      title: 'Test incident',
      message: 'Verified test incident',
      evidence: { requestCount: 10, p95Ms: 6001 },
      recommendation: 'Inspect the verified incident.',
      confidence: 0.9,
      firstSeenAt: new Date(),
      lastSeenAt: new Date()
    });
    const result = await answerAdminQuestion({ conversation: current, question: 'What about the latency solution?' });
    assert.equal(result.answer.content, 'Follow-up answer');
    assert.match(requestBody, /Inspect p95 endpoint timing and database operations before scaling/);
    assert.match(requestBody, /Verified monitoring summary/);
    assert.match(requestBody, /Verified test incident/);
    global.fetch = originalFetch;
    env.AI_PROVIDER = originalProvider;
    env.GEMINI_API_KEY = originalKey;
    configurationDiagnostics.aiProvider.configured = originalConfigured;
    await AdminConversation.deleteMany({ _id: { $in: [previous._id, current._id] } });
    await SystemAlert.deleteOne({ fingerprint: 'assistant-monitoring-test' });
  });

  test('includes a completed assistant request in the monitoring window', async () => {
    const current = await AdminConversation.create({
      owner: admin._id,
      title: 'Telemetry coverage',
      expiresAt: new Date(Date.now() + 86400000)
    });
    await collectSnapshot();
    const response = await request(app)
      .post(`/api/admin/assistant/conversations/${current._id}/messages`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Summarize current telemetry.' });
    assert.equal(response.status, 200);
    const snapshot = await collectSnapshot();
    assert.ok(snapshot.requestCount >= 1);
    assert.equal(snapshot.coverage, 'MEASURED');
    await AdminConversation.deleteOne({ _id: current._id });
  });
});
