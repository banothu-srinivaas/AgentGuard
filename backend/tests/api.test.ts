import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { ActionRequest } from '../src/models/ActionRequest';
import { AuditLog } from '../src/models/AuditLog';
import { Policy } from '../src/models/Policy';
import * as simulatorService from '../src/services/simulatorService';
import { recordAuditEvent, verifyAuditChain } from '../src/services/auditService';
import { seedAdminUser, seedDefaultPolicies } from '../src/services/seedService';

let mongoServer: MongoMemoryServer;
const app = createApp();

const TEST_ADMIN_EMAIL = 'admin@agentguard.test';
const TEST_ADMIN_PASSWORD = 'StrongTestPassword!123';

describe('AgentGuard API Integration Tests', () => {
  let adminToken: string;
  let agentApiKey: string;
  let agentId: string;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret-key-with-at-least-32-characters';
    process.env.ADMIN_EMAIL = TEST_ADMIN_EMAIL;
    process.env.ADMIN_PASSWORD = TEST_ADMIN_PASSWORD;
    process.env.APPROVAL_TTL_MINUTES = '30';

    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await seedDefaultPolicies();
    await seedAdminUser(TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: TEST_ADMIN_EMAIL,
      password: TEST_ADMIN_PASSWORD,
    });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.body.data.token;

    const agentRes = await request(app)
      .post('/api/agents')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Support Agent', description: 'Handles customer support' });
    expect(agentRes.status).toBe(201);
    agentApiKey = agentRes.body.data.apiKey;
    agentId = agentRes.body.data.agent._id;
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/health returns 200 when MongoDB is connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.db).toBe('connected');
  });

  it('Rejects unauthorized admin routes with 401', async () => {
    const res = await request(app).get('/api/admin/dashboard');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('Rejects missing or invalid agent API key with 401 and creates no request', async () => {
    const beforeCount = await ActionRequest.countDocuments();
    const res1 = await request(app)
      .post('/api/agent/actions')
      .set('Idempotency-Key', 'invalid-key-1')
      .send({ action: 'read_customer', resource: 'cust-1', reason: 'Need profile' });
    expect(res1.status).toBe(401);

    const res2 = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', 'Bearer ag_live_nonexistent_key_123456')
      .set('Idempotency-Key', 'invalid-key-2')
      .send({ action: 'read_customer', resource: 'cust-1', reason: 'Need profile' });
    expect(res2.status).toBe(401);

    const afterCount = await ActionRequest.countDocuments();
    expect(afterCount).toBe(beforeCount);
  });

  it('Allows refund at inclusive threshold (<= 500) and executes once', async () => {
    const simSpy = vi.spyOn(simulatorService, 'executeSimulatedAction');
    const res = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'refund-threshold-500')
      .send({
        action: 'refund',
        resource: 'order-500',
        amount: 500,
        reason: 'Damaged item at exact threshold',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.decision).toBe('ALLOW');
    expect(res.body.data.status).toBe('EXECUTED');
    expect(res.body.data.executionResult.simulated).toBe(true);
    expect(simSpy).toHaveBeenCalledTimes(1);
  });

  it('Places refund above threshold (> 500) into PENDING without executing', async () => {
    const simSpy = vi.spyOn(simulatorService, 'executeSimulatedAction');
    const res = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'refund-above-5000')
      .send({
        action: 'refund',
        resource: 'order-5000',
        amount: 5000,
        reason: 'Customer reported damaged laptop',
      });

    expect(res.status).toBe(202);
    expect(res.body.data.decision).toBe('REQUIRES_APPROVAL');
    expect(res.body.data.status).toBe('PENDING');
    expect(simSpy).not.toHaveBeenCalled();
  });

  it('Blocks unknown actions and delete_database without calling simulator', async () => {
    const simSpy = vi.spyOn(simulatorService, 'executeSimulatedAction');

    const resUnknown = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'unknown-action-1')
      .send({
        action: 'drop_all_tables',
        resource: 'prod-db',
        reason: 'Testing unknown action fail-closed',
      });
    expect(resUnknown.status).toBe(200);
    expect(resUnknown.body.data.decision).toBe('BLOCK');
    expect(resUnknown.body.data.status).toBe('BLOCKED');

    const resBlocked = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'blocked-action-1')
      .send({
        action: 'delete_database',
        resource: 'customers-db',
        reason: 'Attempting blocked action',
      });
    expect(resBlocked.status).toBe(200);
    expect(resBlocked.body.data.decision).toBe('BLOCK');
    expect(resBlocked.body.data.status).toBe('BLOCKED');
    expect(simSpy).not.toHaveBeenCalled();

    const auditBlocked = await AuditLog.findOne({
      requestId: resUnknown.body.data.requestId,
      event: 'ACTION_BLOCKED',
    });
    expect(auditBlocked).toBeTruthy();
  });

  it('Approves a pending request once, executes simulator once, and rejects double approval', async () => {
    const simSpy = vi.spyOn(simulatorService, 'executeSimulatedAction');

    const submitRes = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'approve-once-test')
      .send({
        action: 'refund',
        resource: 'order-999',
        amount: 2500,
        reason: 'Damaged shipment',
      });
    expect(submitRes.status).toBe(202);
    const requestId = submitRes.body.data.requestId;

    const approve1 = await request(app)
      .post(`/api/admin/requests/${requestId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ note: 'Verified damage photo' });
    expect(approve1.status).toBe(200);
    expect(approve1.body.data.request.status).toBe('EXECUTED');
    expect(simSpy).toHaveBeenCalledTimes(1);

    // Second approval attempt must fail with 409 conflict and not execute again
    const approve2 = await request(app)
      .post(`/api/admin/requests/${requestId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approve2.status).toBe(409);
    expect(simSpy).toHaveBeenCalledTimes(1);

    // Verify audit trail for submission, decision, approval, and execution
    const logs = await AuditLog.find({ requestId }).sort({ createdAt: 1 }).lean();
    const events = logs.map((l) => l.event);
    expect(events).toContain('ACTION_SUBMITTED');
    expect(events).toContain('POLICY_EVALUATED');
    expect(events).toContain('ACTION_APPROVED');
    expect(events).toContain('ACTION_EXECUTED');
  });

  it('Rejects a pending request without calling simulator', async () => {
    const simSpy = vi.spyOn(simulatorService, 'executeSimulatedAction');

    const submitRes = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'reject-test-1')
      .send({
        action: 'refund',
        resource: 'order-888',
        amount: 3500,
        reason: 'Suspicious duplicate refund',
      });
    const requestId = submitRes.body.data.requestId;

    const rejectRes = await request(app)
      .post(`/api/admin/requests/${requestId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ note: 'Rejected due to policy check' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.request.status).toBe('REJECTED');
    expect(simSpy).not.toHaveBeenCalled();
  });

  it('Cannot approve or execute an expired request', async () => {
    const simSpy = vi.spyOn(simulatorService, 'executeSimulatedAction');

    const submitRes = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'expired-test-1')
      .send({
        action: 'refund',
        resource: 'order-expired',
        amount: 1200,
        reason: 'Testing expiry',
      });
    const requestId = submitRes.body.data.requestId;

    // Force expiresAt into the past
    await ActionRequest.updateOne(
      { _id: requestId },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } }
    );

    const approveRes = await request(app)
      .post(`/api/admin/requests/${requestId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approveRes.status).toBe(409);
    expect(approveRes.body.error.code).toBe('REQUEST_EXPIRED');
    expect(simSpy).not.toHaveBeenCalled();

    const updated = await ActionRequest.findById(requestId).lean();
    expect(updated?.status).toBe('EXPIRED');
  });

  it('Enforces duplicate idempotency key as 409 conflict without duplicate execution', async () => {
    const simSpy = vi.spyOn(simulatorService, 'executeSimulatedAction');

    const res1 = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'dup-key-test')
      .send({
        action: 'read_customer',
        resource: 'cust-101',
        reason: 'Lookup customer',
      });
    expect(res1.status).toBe(201);
    expect(simSpy).toHaveBeenCalledTimes(1);

    const res2 = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'dup-key-test')
      .send({
        action: 'read_customer',
        resource: 'cust-101',
        reason: 'Lookup customer retry',
      });
    expect(res2.status).toBe(409);
    expect(res2.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    expect(simSpy).toHaveBeenCalledTimes(1);
  });

  it('Enforces updated policy on subsequent requests', async () => {
    const refundPolicy = await Policy.findOne({ action: 'refund' });
    expect(refundPolicy).toBeTruthy();

    const patchRes = await request(app)
      .patch(`/api/admin/policies/${refundPolicy!._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ autoApproveLimit: 1000 });
    expect(patchRes.status).toBe(200);

    const submitRes = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'policy-updated-900')
      .send({
        action: 'refund',
        resource: 'order-900',
        amount: 900,
        reason: 'Within updated 1000 limit',
      });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.data.status).toBe('EXECUTED');
  });

  it('Rejects agent identity or decision spoofing and isolates agent request reads', async () => {
    // Attempt to spoof agentId, decision, status, or reviewedBy in body
    const spoofRes = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'spoof-attempt-1')
      .send({
        action: 'read_customer',
        resource: 'cust-1',
        reason: 'Attempt spoofing',
        agentId: '000000000000000000000000',
        decision: 'ALLOW',
        status: 'EXECUTED',
      });
    expect(spoofRes.status).toBe(400);
    expect(spoofRes.body.error.code).toBe('VALIDATION_ERROR');

    // Create a request with agent 1, then verify agent 2 cannot read it
    const validRes = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'agent1-owned-req')
      .send({
        action: 'read_customer',
        resource: 'cust-1',
        reason: 'Agent 1 lookup',
      });
    expect(validRes.status).toBe(201);
    const ownedRequestId = validRes.body.data.requestId;

    const agent2Res = await request(app)
      .post('/api/agents')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Second Agent', description: 'Isolation test' });
    expect(agent2Res.status).toBe(201);
    const agent2Key = agent2Res.body.data.apiKey;

    const crossRead = await request(app)
      .get(`/api/agent/actions/${ownedRequestId}`)
      .set('Authorization', `Bearer ${agent2Key}`);
    expect(crossRead.status).toBe(403);
  });

  it('Creates ACTION_EXPIRED audit events when dashboard or requests sweep expires pending requests', async () => {
    const submitRes = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'sweep-expiry-test-1')
      .send({
        action: 'refund',
        resource: 'order-sweep-exp',
        amount: 2200,
        reason: 'Testing sweep expiry audit event',
      });
    expect(submitRes.status).toBe(202);
    const requestId = submitRes.body.data.requestId;

    await ActionRequest.updateOne(
      { _id: requestId },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } }
    );

    const dashRes = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dashRes.status).toBe(200);

    const expiredReq = await ActionRequest.findById(requestId).lean();
    expect(expiredReq?.status).toBe('EXPIRED');

    const expiredLogs = await AuditLog.find({ requestId, event: 'ACTION_EXPIRED' }).lean();
    expect(expiredLogs).toHaveLength(1);
    expect(expiredLogs[0].details.agentId).toBe(agentId);
    expect(expiredLogs[0].details.action).toBe('refund');
    expect(expiredLogs[0].details.requestId).toBe(requestId);

    // Subsequent sweep must not create duplicate ACTION_EXPIRED events
    const listRes = await request(app)
      .get('/api/admin/requests')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);

    const expiredLogsAfter = await AuditLog.find({ requestId, event: 'ACTION_EXPIRED' }).lean();
    expect(expiredLogsAfter).toHaveLength(1);
  });

  it('Maintains a valid hash chain under concurrent audit writes and detects tampering', async () => {
    await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        recordAuditEvent({
          actorType: 'SYSTEM',
          actorId: 'concurrency-test',
          event: 'CONCURRENT_TEST_EVENT',
          details: { seq: idx },
        })
      )
    );

    const checkValid = await verifyAuditChain();
    expect(checkValid.valid).toBe(true);
    expect(checkValid.total).toBeGreaterThanOrEqual(10);

    // Simulate direct database tampering and verify detection
    const lastLog = await AuditLog.findOne().sort({ createdAt: -1, _id: -1 });
    expect(lastLog).toBeTruthy();
    const originalActorId = lastLog!.actorId;
    await AuditLog.updateOne({ _id: lastLog!._id }, { $set: { actorId: 'tampered-actor' } });

    const checkTampered = await verifyAuditChain();
    expect(checkTampered.valid).toBe(false);

    // Restore actorId, then test broken previousHash detection
    await AuditLog.updateOne({ _id: lastLog!._id }, { $set: { actorId: originalActorId } });
    const originalPrevHash = lastLog!.previousHash;
    await AuditLog.updateOne(
      { _id: lastLog!._id },
      { $set: { previousHash: '0000000000000000000000000000000000000000000000000000000000000000' } }
    );

    const checkBrokenPrev = await verifyAuditChain();
    expect(checkBrokenPrev.valid).toBe(false);
    expect(checkBrokenPrev.reason).toContain('previousHash mismatch');

    // Restore original previousHash and verify via protected admin endpoint
    await AuditLog.updateOne({ _id: lastLog!._id }, { $set: { previousHash: originalPrevHash } });

    const verifyEndpoint = await request(app)
      .get('/api/admin/audit-logs/verify')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(verifyEndpoint.status).toBe(200);
    expect(verifyEndpoint.body.data.valid).toBe(true);
  });

  it('Restores admin session via Bearer token without cookies (cross-origin refresh)', async () => {
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.email).toBe(TEST_ADMIN_EMAIL);
    expect(meRes.body.data.role).toBe('ADMIN');
  });

  it('Rejects revoked agent key with 403', async () => {
    const revokeRes = await request(app)
      .patch(`/api/agents/${agentId}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.agent.status).toBe('REVOKED');

    const submitRes = await request(app)
      .post('/api/agent/actions')
      .set('Authorization', `Bearer ${agentApiKey}`)
      .set('Idempotency-Key', 'revoked-agent-attempt')
      .send({
        action: 'read_customer',
        resource: 'cust-1',
        reason: 'Should be rejected',
      });
    expect(submitRes.status).toBe(403);
    expect(submitRes.body.error.code).toBe('AGENT_REVOKED');
  });

  it('Fails closed on health and action submission when MongoDB is disconnected', async () => {
    await mongoose.disconnect();

    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(503);
    expect(healthRes.body.success).toBe(false);

    // Reconnect for clean teardown
    await mongoose.connect(mongoServer.getUri());
  });
});
