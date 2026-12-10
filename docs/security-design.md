# AgentGuard Security Design

## 1. Agent Credentials
- High-entropy 256-bit random keys generated via `crypto.randomBytes(32)` with prefix `ag_live_`.
- Raw key is returned **once** at creation time and never stored or logged.
- Only the SHA-256 hash (`apiKeyHash`, `select: false`) and a non-secret `keyPrefix` are persisted.
- Verification uses `crypto.timingSafeEqual` on equal-length buffers.
- Revoking an agent (`status: REVOKED`) immediately blocks subsequent requests (`403 AGENT_REVOKED`).

## 2. Administrator Authentication
- Admin credentials are seeded from environment variables (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) using `bcryptjs` (cost factor 12). No default passwords are hardcoded in source.
- JWTs are signed with `JWT_SECRET` and an 8-hour expiry, delivered via `HttpOnly`, `SameSite` cookies (and `Authorization: Bearer` support).
- `/api/auth/login` is protected by `express-rate-limit` (20 attempts per 15 minutes).

## 3. Policy Enforcement & Fail-Closed Design
- Authorization decisions are deterministic and evaluated against MongoDB `Policy` documents.
- Unknown or disabled policies default to `BLOCK`.
- If MongoDB is unavailable, `/api/health` returns `503` and action execution fails closed without calling the simulator.
- Client-supplied fields (`payload`, `decision`, `status`, `agentId`) cannot override policy evaluation or identity.

## 4. Approval Safety & Idempotency
- `{ agentId: 1, idempotencyKey: 1 }` unique compound index prevents race-condition duplicate submissions (`409 IDEMPOTENCY_CONFLICT`).
- Approvals use atomic `findOneAndUpdate` conditioned on `status: 'PENDING'` and `expiresAt > now`, preventing double-approval, double-execution, or execution of expired/rejected requests.

## 5. Input Sanitization & HTTP Hardening
- Strict Zod schemas (`.strict()`) reject unknown fields, negative/NaN/infinite/oversized numbers, and oversized payloads (>4KB).
- `helmet()` security headers, strict `FRONTEND_ORIGIN` CORS allowlist, and 64KB JSON body limits are enforced.

## 6. Tamper-Evident Audit Logs
- `AuditLog` has no update or delete endpoints.
- Sensitive keys (`apiKey`, `password`, `token`, `authorization`, `secret`) are redacted before persistence.
- Each entry computes `entryHash = SHA256(previousHash + timestamp + event + actorType + actorId + requestId + details)`. This makes tampering within the collection detectable, though not impossible for someone with direct database write access.
