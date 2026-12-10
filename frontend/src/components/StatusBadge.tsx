import type { AgentStatus, PolicyDecision, PolicyEffect, RequestStatus, RiskLevel } from '../types';

type BadgeVariant = 'green' | 'amber' | 'red' | 'slate' | 'blue';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  green: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  amber: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  red: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  slate: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
  blue: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
};

function getVariant(
  value: RequestStatus | PolicyDecision | PolicyEffect | AgentStatus | RiskLevel | string
): BadgeVariant {
  switch (value) {
    case 'ALLOW':
    case 'EXECUTED':
    case 'ACTIVE':
    case 'LOW':
      return 'green';
    case 'PENDING':
    case 'APPROVAL':
    case 'REQUIRES_APPROVAL':
    case 'MEDIUM':
      return 'amber';
    case 'BLOCK':
    case 'BLOCKED':
    case 'REJECTED':
    case 'FAILED':
    case 'REVOKED':
    case 'HIGH':
      return 'red';
    case 'APPROVED':
      return 'blue';
    case 'EXPIRED':
    default:
      return 'slate';
  }
}

export function StatusBadge({ value }: { value: string }) {
  const variant = getVariant(value);
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${VARIANT_CLASSES[variant]}`}
    >
      {value}
    </span>
  );
}
