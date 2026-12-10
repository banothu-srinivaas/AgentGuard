import { connectDB, disconnectDB } from '../config/db';
import { getEnv } from '../config/env';
import { seedAdminUser, seedDefaultPolicies } from '../services/seedService';

async function runSeed() {
  const env = getEnv();
  await connectDB(env.mongodbUri);
  await seedDefaultPolicies();
  console.log('Default policies seeded/verified.');

  const created = await seedAdminUser();
  if (created) {
    console.log(`Admin user seeded: ${env.adminEmail}`);
  } else if (!env.adminEmail || !env.adminPassword) {
    console.log('ADMIN_EMAIL / ADMIN_PASSWORD not set; skipped admin seeding.');
  } else {
    console.log(`Admin user already exists: ${env.adminEmail}`);
  }

  await disconnectDB();
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
