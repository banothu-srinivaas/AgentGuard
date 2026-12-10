# AgentGuard Security Design

## 1. Agent Credentials
- High-entropy 256-bit random keys generated via `crypto.randomBytes(32)` with prefix `ag_live_`.
- Raw key is returned **once** at creation time and never stored or logged.
- Only the SHA-256 hash (`apiKeyHash`, `select: false`) and a non-secret `keyPrefix` are persisted.
- Verification uses `crypto.timingSafeEqual` on equal-length buffers.
- Revoking an agent (`status: REVOKED`) immediately blocks subsequent requests (`403 AGENT_REVOKED`).

## 2. Administrator Authentication
- Admin credentials are seeded from environment variables (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) using `bcryptjs` (cost factor 12). No default passwords are hardcoded in source.
- JWTs are signed with `JWT_SECRET` and an 8-hour expiry, delivered via `HttpOnly`, `SameSite` cookies as well as `Authorization: Bearer` headers.
- For cross-origin deployments (e.g., Vercel frontend + Render backend) where browsers may block third-party cookies on refresh, the frontend stores the session JWT in `sessionStorage` (cleared on logout, `401`, or tab close) without exposing any server secrets (`JWT_SECRET`, `ADMIN_PASSWORD`, or agent API keys).
- `/api/auth/login` is protected by `express-rate-limit` (20 attempts per 15 minutes).
- In `NODE_ENV=production`, `getEnv()` enforces `MONGODB_URI`, `JWT_SECRET` (32+ chars), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and an explicit `FRONTEND_ORIGIN` URL (rejecting empty or `*`), and `server.ts` exits non-zero if database connection or seeding fails.
- `demo.ts` requires explicit `ADMIN_EMAIL`, `ADMIN_PASSWORD` (8+ chars), and `JWT_SECRET` (32+ chars) environment variables with zero hardcoded credential fallbacks.

## 3. Policy Enforcement & Fail-Closed Design
- Authorization decisions are deterministic and evaluated against MongoDB `Policy` documents.
- Unknown or disabled policies default to `BLOCK`.
- If MongoDB is unavailable, `/api/health` returns `503` and action execution fails closed without calling the simulator.
- Client-supplied fields (`payload`, `decision`, `status`, `agentId`) cannot override policy evaluation or identity.

## 4. Approval Safety & Idempotency
- `{ agentId: 1, idempotencyKey: 1 }` unique compound index prevents race-condition duplicate submissions (`409 IDEMPOTENCY_CONFLICT`).
- Approvals use atomic `findOneAndUpdate` conditioned on `status: 'PENDING'` and `expiresAt > now`, preventing double-approval, double-execution, or execution of expired/rejected requests.
- `expiryService.ts` transitions overdue `PENDING` requests individually and atomically to `EXPIRED`, recording an `ACTION_EXPIRED` audit event (with `requestId`, `agentId`, `action`, `resource`, and `expiredAt`) without duplicate events.

## 5. Input Sanitization & HTTP Hardening
- Strict Zod schemas (`.strict()`) reject unknown fields, negative/NaN/infinite/oversized numbers, and oversized payloads (>4KB).
- `helmet()` security headers, strict `FRONTEND_ORIGIN` CORS allowlist, and 64KB JSON body limits are enforced.

## 6. Tamper-Evident Audit Logs
- `AuditLog` has no update or delete endpoints.
- Sensitive keys (`apiKey`, `password`, `token`, `authorization`, `secret`) are redacted before persistence.
- Audit writes are serialized in-process via an async queue in `auditService.ts` to prevent hash-chain branching under concurrent requests in this single-instance MVP.
- Each entry computes `entryHash = SHA256(previousHash + timestamp + event + actorType + actorId + requestId + details)`, and `verifyAuditChain()` (exposed via `GET /api/admin/audit-logs/verify`) validates the full chain. This makes tampering within the collection detectable, though not impossible for someone with direct database write access or across uncoordinated multi-instance deployments.
