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

// Single-instance in-process mutex to serialize audit writes and prevent hash-chain branching
let auditWriteQueue: Promise<unknown> = Promise.resolve();

export function recordAuditEvent(params: RecordAuditParams): Promise<IAuditLog> {
  const task = auditWriteQueue.then(async () => {
    const sanitizedDetails = sanitizeObject(params.details || {});
    const lastEntry = await AuditLog.findOne()
      .sort({ createdAt: -1, _id: -1 })
      .select('entryHash')
      .lean();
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
      requestId: params.requestId
        ? new mongoose.Types.ObjectId(params.requestId.toString())
        : undefined,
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
  });

  // Keep the queue alive even if one write fails
  auditWriteQueue = task.catch(() => {});
  return task;
}

export interface AuditChainVerificationResult {
  valid: boolean;
  total: number;
  brokenAtIndex?: number;
  reason?: string;
}

export async function verifyAuditChain(): Promise<AuditChainVerificationResult> {
  const entries = await AuditLog.find().sort({ createdAt: 1, _id: 1 }).lean();
  let expectedPreviousHash = 'GENESIS';

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.previousHash !== expectedPreviousHash) {
      return {
        valid: false,
        total: entries.length,
        brokenAtIndex: i,
        reason: `Entry ${i} (${entry._id}) previousHash mismatch`,
      };
    }

    const recomputedHash = computeAuditHash({
      previousHash: entry.previousHash,
      timestamp: new Date(entry.createdAt).toISOString(),
      event: entry.event,
      actorType: entry.actorType,
      actorId: entry.actorId,
      requestId: entry.requestId ? entry.requestId.toString() : undefined,
      details: (entry.details as Record<string, unknown>) || {},
    });

    if (recomputedHash !== entry.entryHash) {
      return {
        valid: false,
        total: entries.length,
        brokenAtIndex: i,
        reason: `Entry ${i} (${entry._id}) entryHash mismatch`,
      };
    }

    expectedPreviousHash = entry.entryHash;
  }

  return { valid: true, total: entries.length };
}
