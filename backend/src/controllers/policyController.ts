import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { Policy } from '../models/Policy';
import { recordAuditEvent } from '../services/auditService';
import { sendError, sendSuccess } from '../utils/response';
import { updatePolicySchema } from '../validators/schemas';

export async function listPolicies(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const policies = await Policy.find().sort({ action: 1 }).lean();
    sendSuccess(res, { policies });
  } catch (err) {
    next(err);
  }
}

export async function updatePolicy(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = req.params.id as string;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid policy ID');
      return;
    }

    const parsed = updatePolicySchema.parse(req.body);
    const adminEmail = req.admin?.email || 'admin';

    const existing = await Policy.findById(id);
    if (!existing) {
      sendError(res, 404, 'NOT_FOUND', 'Policy not found');
      return;
    }

    const previousState = {
      effect: existing.effect,
      autoApproveLimit: existing.autoApproveLimit,
      enabled: existing.enabled,
      description: existing.description,
    };

    if (parsed.effect !== undefined) existing.effect = parsed.effect;
    if (parsed.autoApproveLimit !== undefined) existing.autoApproveLimit = parsed.autoApproveLimit;
    if (parsed.enabled !== undefined) existing.enabled = parsed.enabled;
    if (parsed.description !== undefined) existing.description = parsed.description;
    existing.updatedBy = adminEmail;

    await existing.save();

    await recordAuditEvent({
      actorType: 'ADMIN',
      actorId: adminEmail,
      event: 'POLICY_UPDATED',
      details: {
        policyId: existing._id.toString(),
        action: existing.action,
        previous: previousState,
        updated: {
          effect: existing.effect,
          autoApproveLimit: existing.autoApproveLimit,
          enabled: existing.enabled,
          description: existing.description,
        },
      },
      ipAddress: req.ip,
    });

    sendSuccess(res, { policy: existing.toJSON() });
  } catch (err) {
    next(err);
  }
}
