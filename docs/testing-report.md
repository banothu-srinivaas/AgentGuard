# AgentGuard Testing Report

## Automated Test Suite

**Command:** `cd backend && npm test` (runs `vitest run` with `mongodb-memory-server`)
**Result:** 2 test files passed, 20 tests passed (0 failed, 0 skipped).

### Unit Tests (`backend/tests/unit.test.ts` — 7 tests)
- State Machine:
  - Allows valid transitions from `PENDING` (`APPROVED`, `REJECTED`, `EXPIRED`) and rejects `PENDING -> EXECUTED`
  - Allows valid transitions from `APPROVED` (`EXECUTED`, `FAILED`) and rejects `APPROVED -> PENDING`
  - Blocks transitions from all terminal states (`REJECTED`, `EXPIRED`, `EXECUTED`, `BLOCKED`, `FAILED`)
- Policy Engine:
  - Fails closed (`BLOCK`) when policy is missing
  - Fails closed (`BLOCK`) when policy is disabled
  - Allows `refund` at inclusive threshold (`<= 500`)
  - Requires approval (`REQUIRES_APPROVAL`) for `refund` above threshold (`> 500`)

### API Integration Tests (`backend/tests/api.test.ts` — 13 tests)
- `GET /api/health` returns `200` when MongoDB is connected
- Rejects unauthorized admin routes with `401`
- Rejects missing or invalid agent API key with `401` and creates no request
- Allows `refund` at inclusive threshold (`500`) and executes simulator once (`201`, `EXECUTED`)
- Places `refund` above threshold (`5000`) into `PENDING` (`202`) without calling simulator
- Blocks unknown actions and `delete_database` (`200`, `BLOCKED`) without calling simulator, and creates `ACTION_BLOCKED` audit entry
- Approves a pending request once (`200`, `EXECUTED`), executes simulator once, rejects second approval (`409`), and verifies audit trail (`ACTION_SUBMITTED`, `POLICY_EVALUATED`, `ACTION_APPROVED`, `ACTION_EXECUTED`)
- Rejects a pending request (`200`, `REJECTED`) without calling simulator
- Rejects approval of expired request (`409 REQUEST_EXPIRED`, transitions to `EXPIRED`) without calling simulator
- Enforces duplicate `Idempotency-Key` as `409 IDEMPOTENCY_CONFLICT` without duplicate execution
- Enforces updated policy (`autoApproveLimit: 1000`) on subsequent requests
- Rejects revoked agent key with `403 AGENT_REVOKED`
- Fails closed on `/api/health` (`503`) when MongoDB is disconnected

## Build Verification

- **Backend TypeScript build (`cd backend && npm run build`):** Passed (`tsc`, exit code 0)
- **Frontend TypeScript + Vite build (`cd frontend && npm run build`):** Passed (`tsc -b && vite build`, exit code 0)

## End-to-End Demo Verification

**Command:** `cd backend && npm run demo` (`tsx src/scripts/demo.ts`)
**Result:** Exit code 0; verified Scenarios 8–15 end-to-end against Express + MongoDB with 21 audit events recorded.
