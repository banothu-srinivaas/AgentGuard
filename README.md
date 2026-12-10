# AgentGuard — AI Agent Permission, Approval & Audit Gateway

AgentGuard is a security gateway placed between autonomous AI agents and business tools. It authenticates registered agents via hashed API keys, evaluates deterministic MongoDB-backed policies (never delegating authorization to an LLM), routes sensitive actions to an administrator approval queue, executes approved actions through a **safe mock simulator**, and records tamper-evident, hash-chained audit logs.

> **Important:** All business operations (`read_customer`, `send_email`, `refund`, `delete_customer`, etc.) are **simulated only**. No real payment processor, external email service, or customer database deletion is connected.

## Tech Stack

- **Frontend:** React 19, Vite, TypeScript, React Router, Tailwind CSS v4, Axios, Lucide Icons
- **Backend:** Node.js, Express, TypeScript, Mongoose, Zod, Helmet, `express-rate-limit`, `bcryptjs`, `jsonwebtoken`
- **Database:** MongoDB (MongoDB Atlas in production; `mongodb-memory-server` for automated tests and local ephemeral demos)
- **Testing:** Vitest + Supertest + `mongodb-memory-server`

## Repository Structure

```
AgentGuard-Emergent/
├── backend/
│   ├── src/
│   │   ├── config/         # Environment & MongoDB connection
│   │   ├── controllers/    # Route handlers (auth, agents, actions, admin, policies, audit)
│   │   ├── middleware/     # JWT/API-key auth, rate limiting, error handling
│   │   ├── models/         # Mongoose schemas (Agent, Policy, ActionRequest, AuditLog, AdminUser)
│   │   ├── routes/         # Express API router
│   │   ├── scripts/        # seed.ts and demo.ts
│   │   ├── services/       # policyEngine, stateMachine, simulatorService, auditService, seedService
│   │   ├── utils/          # crypto, response, sanitize
│   │   ├── validators/     # Zod request schemas
│   │   ├── app.ts
│   │   └── server.ts
│   ├── tests/              # Unit & API integration tests
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/            # Axios API client
│   │   ├── components/     # StatusBadge, ConfirmDialog
│   │   ├── hooks/          # AuthContext / useAuth
│   │   ├── layouts/        # DashboardLayout (dark SaaS shell)
│   │   ├── pages/          # Login, Overview, Approvals, Requests, Policies, Agents, AuditLogs
│   │   ├── types/          # TypeScript interfaces
│   │   └── utils/          # Formatting helpers
│   ├── vercel.json         # SPA rewrite config for Vercel
│   └── package.json
├── docs/
│   ├── architecture.md
│   ├── api-documentation.md
│   ├── security-design.md
│   └── testing-report.md
├── .env.example
└── README.md
```

## Local Setup

### 1. Environment Variables

Copy the separate example files to `backend/.env` and `frontend/.env` (never commit `.env` files):
- `backend/.env.example` → `backend/.env`
- `frontend/.env.example` → `frontend/.env`

**Backend (`backend/.env`)**
```env
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/agentguard
JWT_SECRET=<long-random-secret-at-least-32-chars>
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=<strong-unique-password>
FRONTEND_ORIGIN=http://localhost:5173
APPROVAL_TTL_MINUTES=30
```

In `NODE_ENV=production`, the server validates `MONGODB_URI`, `JWT_SECRET` (32+ chars), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `FRONTEND_ORIGIN` (explicit `http://` or `https://` origin, not `*`), and exits with a non-zero status if database connection or seeding fails.

**Frontend (`frontend/.env`)**
```env
VITE_API_BASE_URL=http://localhost:5000/api
```

### 2. Install Dependencies

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 3. Create the Initial Admin Account & Seed Default Policies

Set `MONGODB_URI`, `ADMIN_EMAIL`, and a strong `ADMIN_PASSWORD` in `backend/.env`, then run:

```bash
cd backend
npm run seed
```

`seed.ts` hashes `ADMIN_PASSWORD` with `bcryptjs` (cost factor 12) and inserts the admin user if it does not already exist, alongside the five default authorization policies (`read_customer`, `send_email`, `refund`, `delete_customer`, `delete_database`).

### 4. Run Locally

```bash
# Terminal 1 — Backend API
cd backend && npm run dev

# Terminal 2 — Frontend Dashboard
cd frontend && npm run dev
```

### 5. Run Tests & End-to-End Demo

```bash
# Automated unit + API integration tests
cd backend && npm test

# End-to-end demo walkthrough (requires explicit credentials; no hardcoded fallback)
# Uses ephemeral in-memory MongoDB if MONGODB_URI is unset
cd backend
ADMIN_EMAIL="admin@example.com" ADMIN_PASSWORD="YourStrongDemoPassword123!" JWT_SECRET="replace-with-a-32-char-or-longer-secret-key" npm run demo
```

## Deployment

- **MongoDB Atlas:**
  - Create a cluster and a least-privilege database user.
  - Restrict Network Access to your Render backend's outbound IPs where possible.
  - Copy the SRV connection string into `MONGODB_URI`.
- **Backend (Render):**
  - Root directory: `backend`
  - Build command: `npm ci && npm run build`
  - Start command: `npm start`
  - Configure all backend environment variables (`NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET` [32+ chars], `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `FRONTEND_ORIGIN=https://<your-vercel-app>.vercel.app`, `APPROVAL_TTL_MINUTES=30`).
- **Frontend (Vercel):**
  - Root directory: `frontend`
  - Build command: `npm run build`
  - Output directory: `dist`
  - Set `VITE_API_BASE_URL=https://<your-render-backend>.onrender.com/api` (used by Axios in `frontend/src/api/client.ts` to reach the Render API; leave as `http://localhost:5000/api` for local dev).
  - `frontend/vercel.json` is included for React Router SPA rewrites.
  - Note on cross-origin sessions: because Vercel and Render are on separate domains, browsers may block third-party `HttpOnly` cookies on refresh; the frontend also stores the session JWT in `sessionStorage` and sends `Authorization: Bearer <token>` (cleared on logout, `401`, or tab close).

## Known Limitations (MVP)

- Single-workspace scope (multi-tenant organization scoping is left for future expansion).
- Synchronous simulated execution after approval; for high-scale production workloads, a durable job queue (e.g., BullMQ/SQS) is recommended.
- Audit log hash chaining is tamper-evident within MongoDB, not a substitute for external WORM/append-only log archival.
