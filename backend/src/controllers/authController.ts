import bcrypt from 'bcryptjs';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getEnv } from '../config/env';
import { ADMIN_COOKIE_NAME } from '../middleware/auth';
import { AdminUser } from '../models/AdminUser';
import { recordAuditEvent } from '../services/auditService';
import { sendError, sendSuccess } from '../utils/response';
import { loginSchema } from '../validators/schemas';

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Valid email and password are required');
      return;
    }

    const { email, password } = parsed.data;
    const admin = await AdminUser.findOne({ email: email.toLowerCase() }).select('+passwordHash');

    if (!admin) {
      await recordAuditEvent({
        actorType: 'ADMIN',
        actorId: email.toLowerCase(),
        event: 'ADMIN_LOGIN_FAILED',
        details: { reason: 'Invalid credentials' },
        ipAddress: req.ip,
      }).catch(() => {});
      sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      return;
    }

    const isMatch = await bcrypt.compare(password, admin.passwordHash);
    if (!isMatch) {
      await recordAuditEvent({
        actorType: 'ADMIN',
        actorId: admin.email,
        event: 'ADMIN_LOGIN_FAILED',
        details: { reason: 'Invalid credentials' },
        ipAddress: req.ip,
      }).catch(() => {});
      sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      return;
    }

    const env = getEnv();
    const token = jwt.sign(
      {
        sub: admin._id.toString(),
        email: admin.email,
        role: admin.role,
      },
      env.jwtSecret,
      { expiresIn: '8h' }
    );

    const isProd = env.nodeEnv === 'production';
    res.cookie(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'none' : 'lax',
      maxAge: 8 * 60 * 60 * 1000,
      path: '/',
    });

    await recordAuditEvent({
      actorType: 'ADMIN',
      actorId: admin.email,
      event: 'ADMIN_LOGIN',
      details: { role: admin.role },
      ipAddress: req.ip,
    });

    sendSuccess(res, {
      token,
      admin: {
        id: admin._id.toString(),
        email: admin.email,
        role: admin.role,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  const env = getEnv();
  const isProd = env.nodeEnv === 'production';
  res.clearCookie(ADMIN_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  });

  if (req.admin) {
    await recordAuditEvent({
      actorType: 'ADMIN',
      actorId: req.admin.email,
      event: 'ADMIN_LOGOUT',
      details: {},
      ipAddress: req.ip,
    }).catch(() => {});
  }

  sendSuccess(res, { loggedOut: true });
}

export async function getMe(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    sendError(res, 401, 'UNAUTHORIZED', 'Not authenticated');
    return;
  }
  sendSuccess(res, {
    id: req.admin.sub,
    email: req.admin.email,
    role: req.admin.role,
  });
}
