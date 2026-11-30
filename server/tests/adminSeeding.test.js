import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { seedAdmin } from '../src/services/adminSeeding.service.js';

const clerkUser = (id = 'user_clerk_admin') => ({
  id,
  primary_email_address_id: 'email_1',
  email_addresses: [{
    id: 'email_1',
    email_address: 'admin@example.com',
    verification: { status: 'verified' }
  }],
  first_name: 'Verified Admin'
});

const fakeClerkFetch = (user = clerkUser()) => async () => new Response(JSON.stringify([user]), { status: 200 });

const makeModel = () => {
  const records = [];
  return {
    records,
    async findOne(query) {
      return records.find((record) => (query.clerkUserId && record.clerkUserId === query.clerkUserId)
        || (query.email && record.email === query.email)) || null;
    },
    async create(record) {
      const created = { _id: `user_${records.length + 1}`, ...record, async save() {} };
      records.push(created);
      return created;
    }
  };
};

describe('secure Clerk admin seeding', () => {
  test('creates an admin from one verified Clerk identity', async () => {
    const model = makeModel();
    const result = await seedAdmin({
      email: 'ADMIN@example.com',
      name: 'Configured Admin',
      secretKey: 'sk_test_secret',
      UserModel: model,
      fetchImpl: fakeClerkFetch()
    });
    assert.equal(result.created, true);
    assert.equal(result.user.role, 'ADMIN');
    assert.equal(result.user.clerkUserId, 'user_clerk_admin');
    assert.equal(result.user.passwordHash, null);
  });

  test('is idempotent and does not create a duplicate', async () => {
    const model = makeModel();
    const options = { email: 'admin@example.com', secretKey: 'sk_test_secret', UserModel: model, fetchImpl: fakeClerkFetch() };
    const first = await seedAdmin(options);
    const second = await seedAdmin(options);
    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.equal(model.records.length, 1);
  });

  test('refuses an unlinked existing email account', async () => {
    const model = makeModel();
    model.records.push({ _id: 'existing', email: 'admin@example.com', role: 'USER', clerkUserId: null });
    await assert.rejects(
      seedAdmin({ email: 'admin@example.com', secretKey: 'sk_test_secret', UserModel: model, fetchImpl: fakeClerkFetch() }),
      /refusing to promote/
    );
    assert.equal(model.records[0].role, 'USER');
  });

  test('requires a uniquely verified Clerk email identity', async () => {
    const model = makeModel();
    const unverified = clerkUser();
    unverified.email_addresses[0].verification.status = 'unverified';
    await assert.rejects(
      seedAdmin({ email: 'admin@example.com', secretKey: 'sk_test_secret', UserModel: model, fetchImpl: fakeClerkFetch(unverified) }),
      /No uniquely verified Clerk identity/
    );
    assert.equal(model.records.length, 0);
  });
});
