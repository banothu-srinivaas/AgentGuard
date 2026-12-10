import mongoose from 'mongoose';
import { ActorType, AuditLog, IAuditLog } from '../models/AuditLog';
import { computeAuditHash } from '../utils/crypto';
import { sanitizeObject } from '../utils/sanitize';

export interface RecordAuditParams {
  requestId?: mongoose.Types.ObjectId | string;
  actorType: ActorType;
  actorId: string;
  event: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

export async function recordAuditEvent(params: RecordAuditParams): Promise<IAuditLog> {
  const sanitizedDetails = sanitizeObject(params.details || {});
  const lastEntry = await AuditLog.findOne().sort({ createdAt: -1, _id: -1 }).select('entryHash').lean();
  const previousHash = lastEntry?.entryHash || 'GENESIS';
  const timestamp = new Date().toISOString();
  const requestIdStr = params.requestId ? params.requestId.toString() : undefined;

  const entryHash = computeAuditHash({
    previousHash,
    timestamp,
    event: params.event,
    actorType: params.actorType,
    actorId: params.actorId,
    requestId: requestIdStr,
    details: sanitizedDetails,
  });

  const doc = await AuditLog.create({
    requestId: params.requestId ? new mongoose.Types.ObjectId(params.requestId.toString()) : undefined,
    actorType: params.actorType,
    actorId: params.actorId,
    event: params.event,
    details: sanitizedDetails,
    ipAddress: params.ipAddress,
    previousHash,
    entryHash,
    createdAt: new Date(timestamp),
  });

  return doc;
}
