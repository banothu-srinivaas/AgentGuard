# AgentGuard Testing Report

## Automated Test Suite

**Command:** `cd backend && npm test` (`vitest run` with `mongodb-memory-server`)
**Result:** 2 test files passed, **31 tests passed** (0 failed, 0 skipped) in 3.49s.

### Unit Tests (`backend/tests/unit.test.ts` — 14 tests)
- **State Machine (3 tests):**
  - Allows valid transitions from `PENDING` (`APPROVED`, `REJECTED`, `EXPIRED`) and rejects `PENDING -> EXECUTED`
  - Allows valid transitions from `APPROVED` (`EXECUTED`, `FAILED`) and rejects `APPROVED -> PENDING`
  - Blocks transitions from all terminal states (`REJECTED`, `EXPIRED`, `EXECUTED`, `BLOCKED`, `FAILED`)
- **Policy Engine (4 tests):**
  - Fails closed (`BLOCK`) when policy is missing or disabled
  - Allows `refund` at inclusive threshold (`<= 500`)
  - Requires approval (`REQUIRES_APPROVAL`) for `refund` above threshold (`> 500`)
- **Production Environment Validation (5 tests):**
  - Accepts valid production configuration
  - Rejects missing `MONGODB_URI`, weak `JWT_SECRET`, missing `ADMIN_EMAIL`/`ADMIN_PASSWORD`, and missing, wildcard (`*`), malformed, or non-HTTP(S) `FRONTEND_ORIGIN`
- **Demo Script Credential Validation (2 tests):**
  - Accepts explicit `ADMIN_EMAIL`, `ADMIN_PASSWORD` (8+ chars), and `JWT_SECRET` (32+ chars)
  - Rejects missing `ADMIN_EMAIL`, short/missing `ADMIN_PASSWORD`, and weak/missing `JWT_SECRET`

### API Integration Tests (`backend/tests/api.test.ts` — 17 tests)
- `GET /api/health` returns `200` when MongoDB is connected and `503` when disconnected
- Rejects unauthorized admin routes with `401`
- Rejects missing or invalid agent API key with `401` and creates no request
- Allows `refund` at inclusive threshold (`500`) and executes simulator once (`201`, `EXECUTED`)
- Places `refund` above threshold (`5000`) into `PENDING` (`202`) without calling simulator
- Blocks unknown actions and `delete_database` (`200`, `BLOCKED`) without calling simulator, and creates `ACTION_BLOCKED` audit entry
- Approves a pending request once (`200`, `EXECUTED`), executes simulator once, rejects second approval (`409`), and verifies audit trail
- Rejects a pending request (`200`, `REJECTED`) without calling simulator
- Rejects approval of expired request (`409 REQUEST_EXPIRED`, transitions to `EXPIRED`) without calling simulator
- Enforces duplicate `Idempotency-Key` as `409 IDEMPOTENCY_CONFLICT` without duplicate execution
- Enforces updated policy (`autoApproveLimit: 1000`) on subsequent requests
- Rejects agent identity/decision spoofing (`400 VALIDATION_ERROR`) and isolates `GET /api/agent/actions/:id` across agents (`403 FORBIDDEN`)
- Creates `ACTION_EXPIRED` audit events (including `requestId`, `agentId`, `action`, `resource`, `expiredAt`) when dashboard or requests sweep expires overdue `PENDING` requests, without duplicate `ACTION_EXPIRED` events on repeated sweeps
- Serializes concurrent `recordAuditEvent` writes, passes `verifyAuditChain()`, detects both modified record fields and broken `previousHash` references, and exposes `GET /api/admin/audit-logs/verify`
- Restores admin session via `Authorization: Bearer <token>` on `GET /api/auth/me` without cookies (cross-origin refresh)
- Rejects revoked agent key with `403 AGENT_REVOKED`

## Clean Install, Lint & Build Verification

- **Backend (`cd backend`):**
  - `npm ci --no-audit --no-fund`: Passed (250 packages)
  - `npm run lint` (`tsc --noEmit`): Passed (exit code 0)
  - `npm run build` (`tsc`): Passed (exit code 0)
- **Frontend (`cd frontend`):**
  - `npm ci --no-audit --no-fund`: Passed (112 packages)
  - `npm run lint` (`tsc -b --noEmit`): Passed (exit code 0)
  - `npm run build` (`tsc -b && vite build`): Passed (exit code 0, built `dist/` in 2.88s)

## End-to-End Demo Verification

**Command:** `cd backend` with explicit `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `JWT_SECRET` -> `npm run demo`
**Result:** Exit code 0; verified admin login, agent registration, `read_customer` (`ALLOW` -> `EXECUTED`), `refund` ₹200 (`ALLOW` -> `EXECUTED`), `refund` ₹5,000 (`PENDING`), admin approve (`EXECUTED`), admin reject (`REJECTED`), `delete_database` (`BLOCKED`), duplicate `Idempotency-Key` (`409`), key revocation (`403`), and 21 audit events recorded.

## Verification Scope & External Dependencies

- **Locally & test-DB verified:** All 31 Vitest unit/integration tests, TypeScript builds/lints, Vite production bundle, and `npm run demo` were executed and verified using `mongodb-memory-server`.
- **Not verified (external infrastructure unavailable):** Live MongoDB Atlas connectivity and live cross-origin Vercel + Render deployment were not executed in this environment because external hosting accounts and production credentials are not present.
