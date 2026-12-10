import { createApp } from './app';
import { connectDB, disconnectDB } from './config/db';
import { getEnv } from './config/env';
import { seedAdminUser, seedDefaultPolicies } from './services/seedService';

async function startServer() {
  const env = getEnv();
  const app = createApp();

  try {
    let mongoUri = env.mongodbUri;
    if (!mongoUri && env.nodeEnv !== 'production' && process.env.USE_MEMORY_MONGO === 'true') {
      // Loaded dynamically via require so production builds without devDependencies still typecheck
      const { MongoMemoryServer } = require('mongodb-memory-server') as {
        MongoMemoryServer: { create: () => Promise<{ getUri: () => string }> };
      };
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
      '[AgentGuard] Startup failed during database connection or seeding:',
      err instanceof Error ? err.message : err
    );
    if (env.nodeEnv === 'production') {
      process.exit(1);
    }
    console.error('[AgentGuard] Development mode: continuing in fail-closed degraded state.');
  }

  const server = app.listen(env.port, () => {
    console.log(`[AgentGuard] API server listening on http://localhost:${env.port}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[AgentGuard] Received ${signal}; shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB().catch(() => {});
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer();
