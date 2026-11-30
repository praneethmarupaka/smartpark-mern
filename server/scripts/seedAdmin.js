import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { seedAdmin } from '../src/services/adminSeeding.service.js';

const main = async () => {
  if (!env.ADMIN_EMAIL || !env.CLERK_SECRET_KEY) {
    throw new Error('Set ADMIN_EMAIL and CLERK_SECRET_KEY before running the admin seeder');
  }
  await mongoose.connect(env.MONGODB_URI);
  const result = await seedAdmin({
    email: env.ADMIN_EMAIL,
    name: env.ADMIN_NAME,
    secretKey: env.CLERK_SECRET_KEY
  });
  console.log(`[Admin seed] ${result.created ? 'created' : 'reconciled'} verified Clerk admin account.`);
};

main()
  .catch((error) => {
    console.error(`[Admin seed] ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.connection.close();
  });
