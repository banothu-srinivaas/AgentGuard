import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { isDBReady } from '../config/db';
import { getEnv } from '../config/env';
import { ActionRequest } from '../models/ActionRequest';
import { recordAuditEvent } from '../services/auditService';
import { evaluateAction } from '../services/policyEngine';
import { executeSimulatedAction } from '../services/simulatorService';
import { assertTransition } from '../services/stateMachine';
import { sendError, sendSuccess } from '../utils/response';
import { sanitizeObject } from '../utils/sanitize';
import { submitActionSchema } from '../validators/schemas';

export async function submitAction(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.agent) {
      sendError(res, 401, 'UNAUTHORIZED', 'Agent authentication required');
      return;
    }

    // Fail closed if database is unavailable
    if (!isDBReady()) {
      sendError(res, 503, 'SERVICE_UNAVAILABLE', 'Database unavailable; failing closed');
      return;
    }

    const idempotencyKey = req.header('Idempotency-Key')?.trim();
    if (!idempotencyKey || idempotencyKey.length > 128) {
      sendError(
        res,
        400,
        'MISSING_IDEMPOTENCY_KEY',
        'A valid Idempotency-Key header (1-128 chars) is required'
      );
      return;
    }

    const parsed = submitActionSchema.parse(req.body);
    const sanitizedPayload = sanitizeObject(parsed.payload);

    // Deterministic policy evaluation
    const evaluation = await evaluateAction({
      action: parsed.action,
      amount: parsed.amount,
      agent: req.agent,
      resource: parsed.resource,
      payload: sanitizedPayload,
    });

    const env = getEnv();
    const initialStatus =
      evaluation.decision === 'BLOCK'
        ? 'BLOCKED'
        : evaluation.decision === 'REQUIRES_APPROVAL'
          ? 'PENDING'
          : 'APPROVED';

    const expiresAt =
      evaluation.decision === 'REQUIRES_APPROVAL'
        ? new Date(Date.now() + env.approvalTtlMinutes * 60 * 1000)
        : undefined;

    let actionRequest;
    try {
      actionRequest = await ActionRequest.create({
        agentId: req.agent._id,
        action: parsed.action,
        resource: parsed.resource,
        amount: parsed.amount,
        reason: parsed.reason,
        payload: sanitizedPayload,
        decision: evaluation.decision,
        status: initialStatus,
        decisionReason: evaluation.reason,
        riskLevel: evaluation.riskLevel,
        idempotencyKey,
        expiresAt,
      });
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: number }).code === 11000
      ) {
        const existing = await ActionRequest.findOne({
          agentId: req.agent._id,
          idempotencyKey,
        }).lean();

        sendError(
          res,
          409,
          'IDEMPOTENCY_CONFLICT',
          'A request with this Idempotency-Key has already been submitted by this agent',
          existing
            ? {
                requestId: existing._id.toString(),
                status: existing.status,
                decision: existing.decision,
              }
            : undefined
        );
        return;
      }
      throw err;
    }

    const agentIdStr = req.agent._id.toString();

    await recordAuditEvent({
      requestId: actionRequest._id,
      actorType: 'AGENT',
      actorId: agentIdStr,
      event: 'ACTION_SUBMITTED',
      details: {
        action: parsed.action,
        resource: parsed.resource,
        amount: parsed.amount,
        idempotencyKey,
      },
      ipAddress: req.ip,
    });

    await recordAuditEvent({
      requestId: actionRequest._id,
      actorType: 'SYSTEM',
      actorId: 'policy-engine',
      event: 'POLICY_EVALUATED',
      details: {
        decision: evaluation.decision,
        riskLevel: evaluation.riskLevel,
        policyId: evaluation.policyId,
        reason: evaluation.reason,
      },
    });

    if (evaluation.decision === 'BLOCK') {
      await recordAuditEvent({
        requestId: actionRequest._id,
        actorType: 'SYSTEM',
        actorId: 'policy-engine',
        event: 'ACTION_BLOCKED',
        details: { action: parsed.action, reason: evaluation.reason },
      });

      sendSuccess(
        res,
        {
          requestId: actionRequest._id.toString(),
          decision: actionRequest.decision,
          status: actionRequest.status,
          riskLevel: actionRequest.riskLevel,
          reason: actionRequest.decisionReason,
        },
        200
      );
      return;
    }

    if (evaluation.decision === 'REQUIRES_APPROVAL') {
      await recordAuditEvent({
        requestId: actionRequest._id,
        actorType: 'SYSTEM',
        actorId: 'policy-engine',
        event: 'ACTION_PENDING_APPROVAL',
        details: {
          action: parsed.action,
          amount: parsed.amount,
          expiresAt: expiresAt?.toISOString(),
        },
      });

      sendSuccess(
        res,
        {
          requestId: actionRequest._id.toString(),
          decision: actionRequest.decision,
          status: actionRequest.status,
          riskLevel: actionRequest.riskLevel,
          reason: actionRequest.decisionReason,
          expiresAt: actionRequest.expiresAt?.toISOString(),
        },
        202
      );
      return;
    }

    // evaluation.decision === 'ALLOW' -> execute via safe simulator
    try {
      assertTransition(actionRequest.status, 'EXECUTED');
      const simResult = await executeSimulatedAction({
        action: actionRequest.action,
        resource: actionRequest.resource,
        amount: actionRequest.amount,
        reason: actionRequest.reason,
        payload: actionRequest.payload,
      });

      actionRequest.status = 'EXECUTED';
      actionRequest.executionResult = simResult as unknown as Record<string, unknown>;
      await actionRequest.save();

      await recordAuditEvent({
        requestId: actionRequest._id,
        actorType: 'SYSTEM',
        actorId: 'simulator',
        event: 'ACTION_EXECUTED',
        details: {
          simulated: true,
          referenceId: simResult.referenceId,
          action: actionRequest.action,
        },
      });

      sendSuccess(
        res,
        {
          requestId: actionRequest._id.toString(),
          decision: actionRequest.decision,
          status: actionRequest.status,
          riskLevel: actionRequest.riskLevel,
          reason: actionRequest.decisionReason,
          executionResult: actionRequest.executionResult,
        },
        201
      );
    } catch (execErr) {
      assertTransition(actionRequest.status, 'FAILED');
      actionRequest.status = 'FAILED';
      actionRequest.executionResult = {
        simulated: true,
        error: execErr instanceof Error ? execErr.message : 'Execution failed',
      };
      await actionRequest.save();

      await recordAuditEvent({
        requestId: actionRequest._id,
        actorType: 'SYSTEM',
        actorId: 'simulator',
        event: 'ACTION_EXECUTION_FAILED',
        details: { error: execErr instanceof Error ? execErr.message : 'Execution failed' },
      });

      sendError(res, 500, 'EXECUTION_FAILED', 'Action was allowed but simulated execution failed');
    }
  } catch (err) {
    next(err);
  }
}

export async function getOwnActionStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.agent) {
      sendError(res, 401, 'UNAUTHORIZED', 'Agent authentication required');
      return;
    }

    const id = req.params.id as string;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid request ID');
      return;
    }

    const actionRequest = await ActionRequest.findById(id).lean();
    if (!actionRequest) {
      sendError(res, 404, 'NOT_FOUND', 'Action request not found');
      return;
    }

    if (actionRequest.agentId.toString() !== req.agent._id.toString()) {
      sendError(res, 403, 'FORBIDDEN', 'Agents may only inspect their own action requests');
      return;
    }

    sendSuccess(res, {
      requestId: actionRequest._id.toString(),
      action: actionRequest.action,
      resource: actionRequest.resource,
      amount: actionRequest.amount,
      decision: actionRequest.decision,
      status: actionRequest.status,
      riskLevel: actionRequest.riskLevel,
      reason: actionRequest.decisionReason,
      expiresAt: actionRequest.expiresAt,
      reviewedAt: actionRequest.reviewedAt,
      executionResult: actionRequest.executionResult,
      createdAt: actionRequest.createdAt,
    });
  } catch (err) {
    next(err);
  }
}
