import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { apiRateLimiter } from './middleware/rateLimit';
import apiRoutes from './routes';
import { sendError } from './utils/response';

export function createApp() {
  const app = express();
  const env = getEnv();

  app.set('trust proxy', 1);

  // Security headers
  app.use(helmet());

  // Strict CORS allowlist
  const allowedOrigins = env.frontendOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        // Allow requests with no origin (curl, server-to-server, mobile)
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    })
  );

  app.use(express.json({ limit: '64kb' }));
  app.use(cookieParser());
  app.use('/api', apiRateLimiter, apiRoutes);

  // 404 fallback
  app.use((_req, res) => {
    sendError(res, 404, 'NOT_FOUND', 'Endpoint not found');
  });

  app.use(errorHandler);
  return app;
}
