import mongoose from 'mongoose';
import { ActionRequest, IActionRequest } from '../models/ActionRequest';
import { recordAuditEvent } from './auditService';

/**
 * Atomically transitions a single overdue PENDING request to EXPIRED and records an ACTION_EXPIRED audit event.
 * Returns the expired document if this call performed the transition, or null if already transitioned / not overdue.
 */
export async function expireRequestIfOverdue(
  requestId: mongoose.Types.ObjectId | string,
  now: Date = new Date(),
  actorId = 'expiry-service'
): Promise<IActionRequest | null> {
  const expiredDoc = await ActionRequest.findOneAndUpdate(
    { _id: requestId, status: 'PENDING', expiresAt: { $lte: now } },
    { $set: { status: 'EXPIRED' } },
    { new: true }
  );

  if (!expiredDoc) {
    return null;
  }

  await recordAuditEvent({
    requestId: expiredDoc._id,
    actorType: 'SYSTEM',
    actorId,
    event: 'ACTION_EXPIRED',
    details: {
      requestId: expiredDoc._id.toString(),
      agentId: expiredDoc.agentId.toString(),
      action: expiredDoc.action,
      resource: expiredDoc.resource,
      expiredAt: expiredDoc.expiresAt?.toISOString(),
    },
  });

  return expiredDoc;
}

/**
 * Sweeps all overdue PENDING requests and transitions each individually with an ACTION_EXPIRED audit event.
 */
export async function expireOverdueRequests(now: Date = new Date()): Promise<number> {
  const overdue = await ActionRequest.find({
    status: 'PENDING',
    expiresAt: { $lte: now },
  })
    .select('_id')
    .lean();

  let expiredCount = 0;
  for (const candidate of overdue) {
    const expired = await expireRequestIfOverdue(candidate._id, now, 'expiry-sweep');
    if (expired) {
      expiredCount += 1;
    }
  }
  return expiredCount;
}
