import { IAgent } from '../models/Agent';
import { Policy } from '../models/Policy';
import { PolicyDecision, RiskLevel } from '../models/ActionRequest';

export interface EvaluateActionInput {
  action: string;
  amount?: number;
  agent: IAgent;
  resource: string;
  payload?: Record<string, unknown>;
}

export interface EvaluateActionResult {
  decision: PolicyDecision;
  reason: string;
  policyId?: string;
  riskLevel: RiskLevel;
}

export async function evaluateAction(input: EvaluateActionInput): Promise<EvaluateActionResult> {
  const normalizedAction = input.action.trim().toLowerCase();

  // Load active policy from MongoDB; if DB fails, this throws so caller fails closed
  const policy = await Policy.findOne({ action: normalizedAction }).lean();

  if (!policy || !policy.enabled) {
    return {
      decision: 'BLOCK',
      reason: !policy
        ? `No policy configured for action "${normalizedAction}". Unknown actions are blocked (fail-closed).`
        : `Policy for action "${normalizedAction}" is currently disabled (fail-closed).`,
      policyId: policy?._id?.toString(),
      riskLevel: 'HIGH',
    };
  }

  const policyId = policy._id.toString();

  if (policy.effect === 'BLOCK') {
    return {
      decision: 'BLOCK',
      reason: policy.description || `Action "${normalizedAction}" is prohibited by policy.`,
      policyId,
      riskLevel: 'HIGH',
    };
  }

  if (policy.effect === 'ALLOW') {
    return {
      decision: 'ALLOW',
      reason: policy.description || `Action "${normalizedAction}" is permitted by policy.`,
      policyId,
      riskLevel: 'LOW',
    };
  }

  // policy.effect === 'APPROVAL'
  if (
    policy.autoApproveLimit > 0 &&
    typeof input.amount === 'number' &&
    Number.isFinite(input.amount) &&
    input.amount >= 0 &&
    input.amount <= policy.autoApproveLimit
  ) {
    return {
      decision: 'ALLOW',
      reason: `Amount ₹${input.amount.toLocaleString('en-IN')} is within the auto-approve limit of ₹${policy.autoApproveLimit.toLocaleString('en-IN')}.`,
      policyId,
      riskLevel: 'LOW',
    };
  }

  const reason =
    policy.autoApproveLimit > 0 && typeof input.amount === 'number'
      ? `Amount ₹${input.amount.toLocaleString('en-IN')} exceeds the automatic approval limit of ₹${policy.autoApproveLimit.toLocaleString('en-IN')}.`
      : `${policy.description} — requires administrator approval.`;

  return {
    decision: 'REQUIRES_APPROVAL',
    reason,
    policyId,
    riskLevel: 'HIGH',
  };
}
