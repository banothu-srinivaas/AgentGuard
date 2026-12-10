import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export interface EnvConfig {
  nodeEnv: string;
  port: number;
  mongodbUri: string;
  jwtSecret: string;
  adminEmail: string;
  adminPassword: string;
  frontendOrigin: string;
  approvalTtlMinutes: number;
}

export function getEnv(): EnvConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const port = Number(process.env.PORT || 5000);
  const mongodbUri = process.env.MONGODB_URI || '';
  const jwtSecret = process.env.JWT_SECRET || '';
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  const frontendOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173';
  const approvalTtlMinutes = Number(process.env.APPROVAL_TTL_MINUTES || 30);

  if (nodeEnv === 'production') {
    if (!mongodbUri) throw new Error('MONGODB_URI is required in production');
    if (!jwtSecret || jwtSecret.length < 32) {
      throw new Error('JWT_SECRET must be at least 32 characters in production');
    }
    if (!adminEmail || !adminPassword) {
      throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required in production');
    }
  }

  return {
    nodeEnv,
    port: Number.isFinite(port) && port > 0 ? port : 5000,
    mongodbUri,
    jwtSecret: jwtSecret || 'dev-only-insecure-secret-do-not-use-in-prod',
    adminEmail,
    adminPassword,
    frontendOrigin,
    approvalTtlMinutes:
      Number.isFinite(approvalTtlMinutes) && approvalTtlMinutes > 0 ? approvalTtlMinutes : 30,
  };
}
