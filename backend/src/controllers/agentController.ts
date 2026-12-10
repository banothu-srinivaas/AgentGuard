import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { Agent } from '../models/Agent';
import { recordAuditEvent } from '../services/auditService';
import { generateApiKey } from '../utils/crypto';
import { sendError, sendSuccess } from '../utils/response';
import { createAgentSchema } from '../validators/schemas';

export async function createAgent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = createAgentSchema.parse(req.body);
    const { rawKey, keyPrefix, keyHash } = generateApiKey();

    const agent = await Agent.create({
      name: parsed.name,
      description: parsed.description,
      apiKeyHash: keyHash,
      keyPrefix,
      status: 'ACTIVE',
    });

    await recordAuditEvent({
      actorType: 'ADMIN',
      actorId: req.admin?.email || 'admin',
      event: 'AGENT_CREATED',
      details: {
        agentId: agent._id.toString(),
        name: agent.name,
        keyPrefix: agent.keyPrefix,
      },
      ipAddress: req.ip,
    });

    // Return the raw API key ONCE only at creation time
    sendSuccess(
      res,
      {
        agent: agent.toJSON(),
        apiKey: rawKey,
      },
      201
    );
  } catch (err) {
    next(err);
  }
}

export async function listAgents(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const agents = await Agent.find().sort({ createdAt: -1 }).lean();
    sendSuccess(res, { agents });
  } catch (err) {
    next(err);
  }
}

export async function revokeAgent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = req.params.id as string;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid agent ID');
      return;
    }

    const agent = await Agent.findByIdAndUpdate(
      id,
      { $set: { status: 'REVOKED' } },
      { new: true }
    );

    if (!agent) {
      sendError(res, 404, 'NOT_FOUND', 'Agent not found');
      return;
    }

    await recordAuditEvent({
      actorType: 'ADMIN',
      actorId: req.admin?.email || 'admin',
      event: 'AGENT_REVOKED',
      details: {
        agentId: agent._id.toString(),
        name: agent.name,
        keyPrefix: agent.keyPrefix,
      },
      ipAddress: req.ip,
    });

    sendSuccess(res, { agent: agent.toJSON() });
  } catch (err) {
    next(err);
  }
}
