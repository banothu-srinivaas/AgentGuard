import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getEnv } from '../config/env';
import { Agent, IAgent } from '../models/Agent';
import { constantTimeHashEquals, hashApiKey } from '../utils/crypto';
import { sendError } from '../utils/response';

export interface AdminTokenPayload {
  sub: string;
  email: string;
  role: 'ADMIN';
}

declare global {
  namespace Express {
    interface Request {
      admin?: AdminTokenPayload;
      agent?: IAgent;
    }
  }
}

export const ADMIN_COOKIE_NAME = 'ag_admin_token';

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  try {
    const env = getEnv();
    let token: string | undefined;

    if (req.cookies && typeof req.cookies[ADMIN_COOKIE_NAME] === 'string') {
      token = req.cookies[ADMIN_COOKIE_NAME];
    } else if (req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.slice(7).trim();
    }

    if (!token) {
      sendError(res, 401, 'UNAUTHORIZED', 'Administrator authentication required');
      return;
    }

    const decoded = jwt.verify(token, env.jwtSecret) as AdminTokenPayload;
    if (!decoded || decoded.role !== 'ADMIN' || !decoded.email) {
      sendError(res, 403, 'FORBIDDEN', 'Administrator role required');
      return;
    }

    req.admin = decoded;
    next();
  } catch {
    sendError(res, 401, 'INVALID_TOKEN', 'Invalid or expired administrator session');
  }
}

export async function requireAgent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      sendError(res, 401, 'MISSING_API_KEY', 'Agent API key is required in Authorization header');
      return;
    }

    const rawKey = authHeader.slice(7).trim();
    if (!rawKey || rawKey.length < 16) {
      sendError(res, 401, 'INVALID_API_KEY', 'Invalid agent API key');
      return;
    }

    const keyHash = hashApiKey(rawKey);
    const keyPrefix = rawKey.slice(0, 14);

    // Look up by keyPrefix and verify hash using constant-time comparison
    const candidates = await Agent.find({ keyPrefix }).select('+apiKeyHash');
    let matchedAgent: IAgent | null = null;
    for (const candidate of candidates) {
      if (constantTimeHashEquals(candidate.apiKeyHash, keyHash)) {
        matchedAgent = candidate;
        break;
      }
    }

    if (!matchedAgent) {
      sendError(res, 401, 'INVALID_API_KEY', 'Invalid agent API key');
      return;
    }

    if (matchedAgent.status !== 'ACTIVE') {
      sendError(res, 403, 'AGENT_REVOKED', 'Agent API key has been revoked');
      return;
    }

    req.agent = matchedAgent;

    // Update lastUsedAt asynchronously without blocking request
    Agent.updateOne({ _id: matchedAgent._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});

    next();
  } catch (err) {
    next(err);
  }
}
