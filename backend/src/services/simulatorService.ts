import crypto from 'crypto';

export interface SimulatorInput {
  action: string;
  resource: string;
  amount?: number;
  reason: string;
  payload?: Record<string, unknown>;
}

export interface SimulatorResult {
  simulated: true;
  referenceId: string;
  action: string;
  resource: string;
  amount?: number;
  message: string;
  executedAt: string;
}

export async function executeSimulatedAction(input: SimulatorInput): Promise<SimulatorResult> {
  const referenceId = `sim_${crypto.randomBytes(6).toString('hex')}`;
  const executedAt = new Date().toISOString();

  let message: string;
  switch (input.action) {
    case 'read_customer':
      message = `[SIMULATED] Read customer profile for resource "${input.resource}".`;
      break;
    case 'send_email':
      message = `[SIMULATED] Queued mock email notification for resource "${input.resource}".`;
      break;
    case 'refund':
      message = `[SIMULATED] Processed mock refund of ₹${(input.amount ?? 0).toLocaleString('en-IN')} for "${input.resource}".`;
      break;
    case 'delete_customer':
      message = `[SIMULATED] Marked mock customer record "${input.resource}" as deleted (no real data affected).`;
      break;
    default:
      message = `[SIMULATED] Executed action "${input.action}" on "${input.resource}".`;
  }

  return {
    simulated: true,
    referenceId,
    action: input.action,
    resource: input.resource,
    ...(input.amount !== undefined ? { amount: input.amount } : {}),
    message,
    executedAt,
  };
}
