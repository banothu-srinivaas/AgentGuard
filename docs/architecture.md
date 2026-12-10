# AgentGuard Architecture

## System Overview

AgentGuard is a modular monolith composed of a React + TypeScript dashboard (`frontend/`) and an Express + TypeScript security gateway (`backend/`) backed by MongoDB.

```
┌──────────────────┐       HTTPS + API Key        ┌────────────────────────────────┐
│   AI Agent(s)    │ ───────────────────────────► │       AgentGuard Gateway       │
└──────────────────┘                              │                                │
                                                  │  1. Auth (SHA-256 + timingSafe)│
┌──────────────────┐       HTTPS + JWT Cookie     │  2. Zod Input Validation       │
│  Admin Dashboard │ ───────────────────────────► │  3. Idempotency Index Check    │
└──────────────────┘                              │  4. Deterministic PolicyEngine │
                                                  │  5. State Machine & Simulator  │
                                                  │  6. Hash-Chained AuditLog      │
                                                  └───────────────┬────────────────┘
                                                                  │ Mongoose
                                                                  ▼
                                                  ┌────────────────────────────────┐
                                                  │         MongoDB Atlas          │
                                                  │  Agents, Policies, Requests,   │
                                                  │  AuditLogs, AdminUsers         │
                                                  └────────────────────────────────┘
```

## Request Lifecycle & State Machine

1. **Authentication & Validation:** Agent submits `POST /api/agent/actions` with `Authorization: Bearer <api-key>` and `Idempotency-Key` header.
2. **Idempotency:** Enforced atomically via a unique compound index `{ agentId: 1, idempotencyKey: 1 }` on `ActionRequest`. Duplicate submissions return `409 IDEMPOTENCY_CONFLICT`.
3. **Deterministic Policy Evaluation:** `evaluateAction` loads the policy for the normalized `action` from MongoDB:
   - Missing or disabled policy → `BLOCK` (fail-closed)
   - `BLOCK` effect → `BLOCKED`
   - `ALLOW` effect → `APPROVED` → `EXECUTED` (or `FAILED`)
   - `APPROVAL` effect → if `autoApproveLimit > 0` and `amount <= autoApproveLimit`, `ALLOW` → `EXECUTED`; otherwise `PENDING` with `expiresAt`.
4. **Human Approval / Rejection & Expiry:**
   - `POST /api/admin/requests/:id/approve` atomically transitions `PENDING` (and non-expired) → `APPROVED`, logs `ACTION_APPROVED`, then runs `executeSimulatedAction` to transition `APPROVED` → `EXECUTED` (or `FAILED`).
   - `POST /api/admin/requests/:id/reject` atomically transitions `PENDING` → `REJECTED` without calling the simulator.
   - Overdue `PENDING` requests are individually and atomically transitioned to `EXPIRED` with an `ACTION_EXPIRED` audit event (no silent bulk updates).
   - Terminal states (`EXECUTED`, `BLOCKED`, `REJECTED`, `EXPIRED`, `FAILED`) cannot transition further.

## Trust Boundaries

- **Agent Boundary:** Agents are untrusted callers; their `agentId` is derived solely from the verified API key hash, never from request JSON.
- **Policy Boundary:** Authorization is strictly deterministic in backend code; no LLM is used in the security decision path.
- **Execution Boundary:** All business actions are executed in `simulatorService.ts` (mocked only).
