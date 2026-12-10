# AgentGuard API Documentation

All responses follow a consistent JSON envelope:
- Success: `{ "success": true, "data": { ... } }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details"?: ... } }`

## Public Endpoints

### `GET /api/health`
Returns `200 OK` when the API and MongoDB are connected, or `503 SERVICE_UNAVAILABLE` when MongoDB is disconnected.

### `POST /api/auth/login` (Rate-limited)
Authenticates an administrator using `email` and `password`. Sets an `HttpOnly` JWT cookie (`ag_admin_token`) and returns `{ token, admin }`.

## Agent Endpoints (`Authorization: Bearer <agent-api-key>`)

### `POST /api/agent/actions`
Requires `Idempotency-Key` header (1–128 chars).
Body:
```json
{
  "action": "refund",
  "resource": "order-123",
  "amount": 5000,
  "reason": "Customer reported a damaged product",
  "payload": { "orderReference": "order-123" }
}
```
Responses:
- `201 Created`: `ALLOW` → `EXECUTED`
- `202 Accepted`: `REQUIRES_APPROVAL` → `PENDING`
- `200 OK`: `BLOCK` → `BLOCKED`
- `400 Bad Request`: Validation error or missing `Idempotency-Key`
- `401 Unauthorized`: Missing or invalid API key
- `403 Forbidden`: Revoked agent key
- `409 Conflict`: Duplicate `Idempotency-Key` for this agent

### `GET /api/agent/actions/:id`
Retrieves status of an action request owned by the authenticated agent (`403` if owned by another agent).

## Admin Endpoints (`Admin JWT via Cookie or Bearer Token`)

- `POST /api/auth/logout` — Clears session cookie
- `GET /api/auth/me` — Returns current admin identity
- `POST /api/agents` — Registers a new agent and returns the raw API key **once**
- `GET /api/agents` — Lists agents (never returns `apiKeyHash`)
- `PATCH /api/agents/:id/revoke` — Revokes an agent API key immediately
- `GET /api/admin/dashboard` — Returns MongoDB-computed metrics, decision breakdown, pending queue, and recent activity
- `GET /api/admin/requests` — Paginated/filterable action requests (`status`, `action`, `agentId`, `search`, `page`, `limit`)
- `GET /api/admin/requests/:id` — Detailed request view + audit trail
- `POST /api/admin/requests/:id/approve` — Atomically approves a `PENDING` non-expired request and executes the simulator once
- `POST /api/admin/requests/:id/reject` — Atomically rejects a `PENDING` request without execution
- `GET /api/admin/policies` — Lists all authorization policies
- `PATCH /api/admin/policies/:id` — Updates `effect`, `autoApproveLimit`, `enabled`, or `description`
- `GET /api/admin/audit-logs` — Paginated/filterable append-only audit logs (`event`, `actorType`, `requestId`, `search`, `page`, `limit`)
- `GET /api/admin/audit-logs/verify` — Verifies the tamper-evident hash chain across all audit log entries (`{ valid, total, brokenAtIndex?, reason? }`)
