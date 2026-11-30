import { User } from '../models/User.model.js';

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

const getVerifiedEmail = (clerkUser) => {
  const addresses = Array.isArray(clerkUser?.email_addresses) ? clerkUser.email_addresses : [];
  const primaryId = clerkUser.primary_email_address_id;
  const primary = addresses.find((address) => address.id === primaryId) || addresses[0];
  return primary?.verification?.status === 'verified' ? normalizeEmail(primary.email_address) : '';
};

export const getClerkIdentity = async ({ email, secretKey, fetchImpl = fetch }) => {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !secretKey) {
    throw new Error('ADMIN_EMAIL and CLERK_SECRET_KEY are required');
  }

  const url = new URL('https://api.clerk.com/v1/users');
  url.searchParams.set('email_address', normalizedEmail);
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${secretKey}` }
  });
  if (!response.ok) {
    throw new Error(`Clerk identity lookup failed with status ${response.status}`);
  }
  const users = await response.json();
  const matches = Array.isArray(users) ? users.filter((user) => getVerifiedEmail(user) === normalizedEmail) : [];
  if (matches.length !== 1) {
    throw new Error(matches.length ? 'Clerk identity lookup returned multiple verified matches' : 'No uniquely verified Clerk identity matches ADMIN_EMAIL');
  }
  const clerkUser = matches[0];
  if (!clerkUser.id) throw new Error('Verified Clerk identity has no stable user ID');
  return { id: clerkUser.id, email: normalizedEmail, name: clerkUser.first_name || clerkUser.username || '' };
};

export const seedAdmin = async ({
  email,
  name,
  secretKey,
  UserModel = User,
  fetchImpl = fetch
}) => {
  const identity = await getClerkIdentity({ email, secretKey, fetchImpl });
  const byClerkId = await UserModel.findOne({ clerkUserId: identity.id });
  const byEmail = await UserModel.findOne({ email: identity.email });

  if (byClerkId && byEmail && String(byClerkId._id) !== String(byEmail._id)) {
    throw new Error('Clerk identity and email belong to different SmartPark accounts');
  }
  const existing = byClerkId || byEmail;

  if (existing) {
    if (existing.clerkUserId && existing.clerkUserId !== identity.id) {
      throw new Error('Configured email is already linked to a different Clerk identity');
    }
    if (byClerkId && normalizeEmail(existing.email) !== identity.email) {
      throw new Error('Clerk identity is linked to a different SmartPark email');
    }
    if (byEmail && !existing.clerkUserId) {
      throw new Error('Configured email matches an account without a verified Clerk identity; refusing to promote it');
    }
    if (existing.role !== 'ADMIN') {
      existing.role = 'ADMIN';
    }
    if (!existing.clerkUserId) existing.clerkUserId = identity.id;
    if (!existing.name && name) existing.name = name.trim();
    if (!existing.passwordHash) existing.passwordHash = null;
    await existing.save();
    return { created: false, linked: true, user: existing };
  }

  const user = await UserModel.create({
    name: String(name || identity.name || 'SmartPark Administrator').trim(),
    email: identity.email,
    clerkUserId: identity.id,
    passwordHash: null,
    role: 'ADMIN',
    status: 'ACTIVE'
  });
  return { created: true, linked: true, user };
};
