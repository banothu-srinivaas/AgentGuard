import { Router } from 'express';
import { isDBReady } from '../config/db';
import { getOwnActionStatus, submitAction } from '../controllers/actionController';
import {
  approveRequest,
  getDashboard,
  getRequestById,
  listRequests,
  rejectRequest,
} from '../controllers/adminController';
import { createAgent, listAgents, revokeAgent } from '../controllers/agentController';
import { listAuditLogs, verifyAuditLogs } from '../controllers/auditController';
import { getMe, login, logout } from '../controllers/authController';
import { listPolicies, updatePolicy } from '../controllers/policyController';
import { requireAdmin, requireAgent } from '../middleware/auth';
import { loginRateLimiter } from '../middleware/rateLimit';
import { sendError, sendSuccess } from '../utils/response';

const router = Router();

// Public health check
router.get('/health', (_req, res) => {
  const dbReady = isDBReady();
  if (!dbReady) {
    sendError(res, 503, 'SERVICE_UNAVAILABLE', 'Database is not connected', {
      status: 'degraded',
      db: 'disconnected',
    });
    return;
  }

  sendSuccess(res, {
    status: 'ok',
    service: 'agentguard-api',
    db: 'connected',
    timestamp: new Date().toISOString(),
  });
});

// Admin authentication
router.post('/auth/login', loginRateLimiter, login);
router.post('/auth/logout', requireAdmin, logout);
router.get('/auth/me', requireAdmin, getMe);

// Agent management (Admin)
router.post('/agents', requireAdmin, createAgent);
router.get('/agents', requireAdmin, listAgents);
router.patch('/agents/:id/revoke', requireAdmin, revokeAgent);

// Agent action submission & status (Agent API key)
router.post('/agent/actions', requireAgent, submitAction);
router.get('/agent/actions/:id', requireAgent, getOwnActionStatus);

// Admin dashboard, requests & approvals
router.get('/admin/dashboard', requireAdmin, getDashboard);
router.get('/admin/requests', requireAdmin, listRequests);
router.get('/admin/requests/:id', requireAdmin, getRequestById);
router.post('/admin/requests/:id/approve', requireAdmin, approveRequest);
router.post('/admin/requests/:id/reject', requireAdmin, rejectRequest);

// Admin policies
router.get('/admin/policies', requireAdmin, listPolicies);
router.patch('/admin/policies/:id', requireAdmin, updatePolicy);

// Admin audit logs (append-only; no update or delete endpoints)
router.get('/admin/audit-logs', requireAdmin, listAuditLogs);
router.get('/admin/audit-logs/verify', requireAdmin, verifyAuditLogs);

export default router;
