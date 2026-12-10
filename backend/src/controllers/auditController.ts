import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { AuditLog } from '../models/AuditLog';
import { verifyAuditChain } from '../services/auditService';
import { sendSuccess } from '../utils/response';

export async function listAuditLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};
    if (typeof req.query.event === 'string' && req.query.event.trim()) {
      filter.event = req.query.event.trim().toUpperCase();
    }
    if (typeof req.query.actorType === 'string' && req.query.actorType.trim()) {
      filter.actorType = req.query.actorType.trim().toUpperCase();
    }
    if (typeof req.query.requestId === 'string' && mongoose.Types.ObjectId.isValid(req.query.requestId)) {
      filter.requestId = new mongoose.Types.ObjectId(req.query.requestId);
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { event: { $regex: escaped, $options: 'i' } },
        { actorId: { $regex: escaped, $options: 'i' } },
      ];
    }

    const [logs, total] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      AuditLog.countDocuments(filter),
    ]);

    sendSuccess(res, {
      logs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyAuditLogs(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const verification = await verifyAuditChain();
    sendSuccess(res, verification);
  } catch (err) {
    next(err);
  }
}
