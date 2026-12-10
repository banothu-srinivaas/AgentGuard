import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ActionRequest } from '../models/ActionRequest';
import { Agent } from '../models/Agent';
import { AuditLog } from '../models/AuditLog';
import { Policy } from '../models/Policy';
import { recordAuditEvent } from '../services/auditService';
import { executeSimulatedAction } from '../services/simulatorService';
import { assertTransition } from '../services/stateMachine';
import { sendError, sendSuccess } from '../utils/response';
import { approveRequestSchema, rejectRequestSchema } from '../validators/schemas';

export async function getDashboard(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Expire overdue pending requests on dashboard read for accurate metrics
    const now = new Date();
    await ActionRequest.updateMany(
      { status: 'PENDING', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED' } }
    );

    const [
      statusCounts,
      decisionCounts,
      activeAgentsCount,
      totalPoliciesCount,
      recentActivity,
      pendingQueue,
    ] = await Promise.all([
      ActionRequest.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      ActionRequest.aggregate([{ $group: { _id: '$decision', count: { $sum: 1 } } }]),
      Agent.countDocuments({ status: 'ACTIVE' }),
      Policy.countDocuments({ enabled: true }),
      ActionRequest.find()
        .sort({ createdAt: -1 })
        .limit(8)
        .populate('agentId', 'name keyPrefix status')
        .lean(),
      ActionRequest.find({ status: 'PENDING' })
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('agentId', 'name keyPrefix status')
        .lean(),
    ]);

    const statusMap: Record<string, number> = {};
    let totalRequests = 0;
    for (const item of statusCounts) {
      statusMap[item._id as string] = item.count as number;
      totalRequests += item.count as number;
    }

    const decisionMap: Record<string, number> = {
      ALLOW: 0,
      REQUIRES_APPROVAL: 0,
      BLOCK: 0,
    };
    for (const item of decisionCounts) {
      decisionMap[item._id as string] = item.count as number;
    }

    const executedCount = statusMap['EXECUTED'] || 0;
    const pendingCount = statusMap['PENDING'] || 0;
    const blockedCount = statusMap['BLOCKED'] || 0;
    const rejectedCount = statusMap['REJECTED'] || 0;
    const expiredCount = statusMap['EXPIRED'] || 0;
    const failedCount = statusMap['FAILED'] || 0;

    const approvalRate =
      totalRequests > 0 ? Math.round((executedCount / totalRequests) * 100) : 0;

    sendSuccess(res, {
      metrics: {
        totalRequests,
        pendingCount,
        executedCount,
        blockedCount,
        rejectedCount,
        expiredCount,
        failedCount,
        approvalRate,
        activeAgentsCount,
        activePoliciesCount: totalPoliciesCount,
      },
      decisionBreakdown: decisionMap,
      recentActivity,
      pendingQueue,
    });
  } catch (err) {
    next(err);
  }
}

export async function listRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};
    if (typeof req.query.status === 'string' && req.query.status.trim()) {
      filter.status = req.query.status.trim().toUpperCase();
    }
    if (typeof req.query.action === 'string' && req.query.action.trim()) {
      filter.action = req.query.action.trim().toLowerCase();
    }
    if (typeof req.query.agentId === 'string' && mongoose.Types.ObjectId.isValid(req.query.agentId)) {
      filter.agentId = new mongoose.Types.ObjectId(req.query.agentId);
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { action: { $regex: escaped, $options: 'i' } },
        { resource: { $regex: escaped, $options: 'i' } },
        { reason: { $regex: escaped, $options: 'i' } },
      ];
    }

    const [requests, total] = await Promise.all([
      ActionRequest.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('agentId', 'name keyPrefix status')
        .lean(),
      ActionRequest.countDocuments(filter),
    ]);

    sendSuccess(res, {
      requests,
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

export async function getRequestById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = req.params.id as string;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid request ID');
      return;
    }

    const request = await ActionRequest.findById(id)
      .populate('agentId', 'name keyPrefix status')
      .lean();

    if (!request) {
      sendError(res, 404, 'NOT_FOUND', 'Action request not found');
      return;
    }

    const auditHistory = await AuditLog.find({ requestId: request._id })
      .sort({ createdAt: 1 })
      .lean();

    sendSuccess(res, { request, auditHistory });
  } catch (err) {
    next(err);
  }
}

export async function approveRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = req.params.id as string;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid request ID');
      return;
    }

    const parsedBody = approveRequestSchema.parse(req.body || {});
    const now = new Date();
    const adminEmail = req.admin?.email || 'admin';

    // First atomically mark as EXPIRED if it is PENDING and past expiresAt
    const expiredDoc = await ActionRequest.findOneAndUpdate(
      { _id: id, status: 'PENDING', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED' } },
      { new: true }
    );

    if (expiredDoc) {
      await recordAuditEvent({
        requestId: expiredDoc._id,
        actorType: 'SYSTEM',
        actorId: 'expiry-check',
        event: 'ACTION_EXPIRED',
        details: { expiredAt: expiredDoc.expiresAt?.toISOString() },
      });
      sendError(res, 409, 'REQUEST_EXPIRED', 'Approval window has expired for this request');
      return;
    }

    // Atomic conditional transition: PENDING (not expired) -> APPROVED
    const approvedDoc = await ActionRequest.findOneAndUpdate(
      {
        _id: id,
        status: 'PENDING',
        $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
      },
      {
        $set: {
          status: 'APPROVED',
          reviewedBy: adminEmail,
          reviewedAt: now,
        },
      },
      { new: true }
    );

    if (!approvedDoc) {
      const existing = await ActionRequest.findById(id).lean();
      if (!existing) {
        sendError(res, 404, 'NOT_FOUND', 'Action request not found');
        return;
      }
      sendError(
        res,
        409,
        'INVALID_STATE',
        `Request cannot be approved because its current status is ${existing.status}`
      );
      return;
    }

    await recordAuditEvent({
      requestId: approvedDoc._id,
      actorType: 'ADMIN',
      actorId: adminEmail,
      event: 'ACTION_APPROVED',
      details: {
        action: approvedDoc.action,
        amount: approvedDoc.amount,
        note: parsedBody.note,
      },
      ipAddress: req.ip,
    });

    // Execute via safe simulator (separate stage from approval)
    try {
      assertTransition(approvedDoc.status, 'EXECUTED');
      const simResult = await executeSimulatedAction({
        action: approvedDoc.action,
        resource: approvedDoc.resource,
        amount: approvedDoc.amount,
        reason: approvedDoc.reason,
        payload: approvedDoc.payload,
      });

      const executedDoc = await ActionRequest.findOneAndUpdate(
        { _id: approvedDoc._id, status: 'APPROVED' },
        { $set: { status: 'EXECUTED', executionResult: simResult } },
        { new: true }
      ).populate('agentId', 'name keyPrefix status');

      await recordAuditEvent({
        requestId: approvedDoc._id,
        actorType: 'SYSTEM',
        actorId: 'simulator',
        event: 'ACTION_EXECUTED',
        details: {
          simulated: true,
          referenceId: simResult.referenceId,
          action: approvedDoc.action,
        },
      });

      sendSuccess(res, { request: executedDoc });
    } catch (execErr) {
      assertTransition(approvedDoc.status, 'FAILED');
      const errMsg = execErr instanceof Error ? execErr.message : 'Execution failed';
      const failedDoc = await ActionRequest.findOneAndUpdate(
        { _id: approvedDoc._id, status: 'APPROVED' },
        { $set: { status: 'FAILED', executionResult: { simulated: true, error: errMsg } } },
        { new: true }
      );

      await recordAuditEvent({
        requestId: approvedDoc._id,
        actorType: 'SYSTEM',
        actorId: 'simulator',
        event: 'ACTION_EXECUTION_FAILED',
        details: { error: errMsg },
      });

      sendError(res, 500, 'EXECUTION_FAILED', 'Request approved but execution failed', {
        request: failedDoc,
      });
    }
  } catch (err) {
    next(err);
  }
}

export async function rejectRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = req.params.id as string;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid request ID');
      return;
    }

    const parsedBody = rejectRequestSchema.parse(req.body || {});
    const now = new Date();
    const adminEmail = req.admin?.email || 'admin';

    // Expire first if past expiresAt
    const expiredDoc = await ActionRequest.findOneAndUpdate(
      { _id: id, status: 'PENDING', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED' } },
      { new: true }
    );

    if (expiredDoc) {
      await recordAuditEvent({
        requestId: expiredDoc._id,
        actorType: 'SYSTEM',
        actorId: 'expiry-check',
        event: 'ACTION_EXPIRED',
        details: { expiredAt: expiredDoc.expiresAt?.toISOString() },
      });
      sendError(res, 409, 'REQUEST_EXPIRED', 'Approval window has expired for this request');
      return;
    }

    // Atomic transition PENDING -> REJECTED
    const rejectedDoc = await ActionRequest.findOneAndUpdate(
      {
        _id: id,
        status: 'PENDING',
        $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
      },
      {
        $set: {
          status: 'REJECTED',
          reviewedBy: adminEmail,
          reviewedAt: now,
        },
      },
      { new: true }
    ).populate('agentId', 'name keyPrefix status');

    if (!rejectedDoc) {
      const existing = await ActionRequest.findById(id).lean();
      if (!existing) {
        sendError(res, 404, 'NOT_FOUND', 'Action request not found');
        return;
      }
      sendError(
        res,
        409,
        'INVALID_STATE',
        `Request cannot be rejected because its current status is ${existing.status}`
      );
      return;
    }

    await recordAuditEvent({
      requestId: rejectedDoc._id,
      actorType: 'ADMIN',
      actorId: adminEmail,
      event: 'ACTION_REJECTED',
      details: {
        action: rejectedDoc.action,
        amount: rejectedDoc.amount,
        note: parsedBody.note,
      },
      ipAddress: req.ip,
    });

    sendSuccess(res, { request: rejectedDoc });
  } catch (err) {
    next(err);
  }
}
