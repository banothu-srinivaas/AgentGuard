export type PolicyEffect = 'ALLOW' | 'APPROVAL' | 'BLOCK';
export type PolicyDecision = 'ALLOW' | 'REQUIRES_APPROVAL' | 'BLOCK';
export type RequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXECUTED'
  | 'BLOCKED'
  | 'FAILED'
  | 'EXPIRED';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type AgentStatus = 'ACTIVE' | 'REVOKED';

export interface AdminUser {
  id: string;
  email: string;
  role: 'ADMIN';
}

export interface Agent {
  _id: string;
  name: string;
  description?: string;
  keyPrefix: string;
  status: AgentStatus;
  lastUsedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Policy {
  _id: string;
  action: string;
  effect: PolicyEffect;
  autoApproveLimit: number;
  enabled: boolean;
  description: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActionRequest {
  _id: string;
  agentId: Agent | string;
  action: string;
  resource: string;
  amount?: number;
  reason: string;
  payload: Record<string, unknown>;
  decision: PolicyDecision;
  status: RequestStatus;
  decisionReason: string;
  riskLevel: RiskLevel;
  idempotencyKey: string;
  expiresAt?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  executionResult?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  _id: string;
  requestId?: string | null;
  actorType: 'AGENT' | 'ADMIN' | 'SYSTEM';
  actorId: string;
  event: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  previousHash: string;
  entryHash: string;
  createdAt: string;
}

export interface DashboardData {
  metrics: {
    totalRequests: number;
    pendingCount: number;
    executedCount: number;
    blockedCount: number;
    rejectedCount: number;
    expiredCount: number;
    failedCount: number;
    approvalRate: number;
    activeAgentsCount: number;
    activePoliciesCount: number;
  };
  decisionBreakdown: {
    ALLOW: number;
    REQUIRES_APPROVAL: number;
    BLOCK: number;
  };
  recentActivity: ActionRequest[];
  pendingQueue: ActionRequest[];
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
