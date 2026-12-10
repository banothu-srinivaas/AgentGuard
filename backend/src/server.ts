import { createApp } from './app';
import { connectDB } from './config/db';
import { getEnv } from './config/env';
import { seedAdminUser, seedDefaultPolicies } from './services/seedService';

async function startServer() {
  const env = getEnv();
  const app = createApp();

  try {
    let mongoUri = env.mongodbUri;
    if (!mongoUri && env.nodeEnv !== 'production' && process.env.USE_MEMORY_MONGO === 'true') {
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      const memServer = await MongoMemoryServer.create();
      mongoUri = memServer.getUri();
      console.log('[AgentGuard] Started in-memory MongoDB for local development');
    }

    await connectDB(mongoUri);
    console.log('[AgentGuard] Connected to MongoDB');
    await seedDefaultPolicies();
    const adminCreated = await seedAdminUser();
    if (adminCreated) {
      console.log(`[AgentGuard] Seeded admin user: ${env.adminEmail}`);
    }
  } catch (err) {
    console.error(
      '[AgentGuard] Failed to connect to MongoDB. Server will start in fail-closed degraded state:',
      err instanceof Error ? err.message : err
    );
  }

  app.listen(env.port, () => {
    console.log(`[AgentGuard] API server listening on http://localhost:${env.port}`);
  });
}

startServer();
