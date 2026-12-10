import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createApp } from '../app';
import { seedAdminUser, seedDefaultPolicies } from '../services/seedService';

async function runDemo() {
  const demoEmail = process.env.ADMIN_EMAIL || 'admin@agentguard.demo';
  const demoPassword = process.env.ADMIN_PASSWORD || 'DemoAdminPass!2026';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'demo-secret-key-at-least-32-chars-long';
  process.env.ADMIN_EMAIL = demoEmail;
  process.env.ADMIN_PASSWORD = demoPassword;

  let mongoServer: MongoMemoryServer | null = null;
  if (process.env.MONGODB_URI) {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('[Demo] Connected to configured MONGODB_URI');
  } else {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    console.log('[Demo] Started ephemeral in-memory MongoDB for local demo');
  }

  await seedDefaultPolicies();
  await seedAdminUser(demoEmail, demoPassword);

  const app = createApp();
  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 5055;
  const baseUrl = `http://localhost:${port}/api`;

  const reqJson = async (path: string, options: RequestInit = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const body = await res.json();
    return { status: res.status, body };
  };

  try {
    console.log('\n--- 1. Admin Login ---');
    const login = await reqJson('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: demoEmail, password: demoPassword }),
    });
    const adminToken = login.body.data.token;
    console.log(`Admin logged in (${login.status}): ${login.body.data.admin.email}`);

    console.log('\n--- 2. Register Demo Agent ---');
    const agentRes = await reqJson('/agents', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Demo Support Agent', description: 'E2E Demo Runner' }),
    });
    const agentId = agentRes.body.data.agent._id;
    const agentKey = agentRes.body.data.apiKey;
    console.log(`Agent registered (${agentRes.status}): ${agentRes.body.data.agent.keyPrefix}...`);

    console.log('\n--- 3. Scenario 8: read_customer -> ALLOW -> EXECUTED ---');
    const readRes = await reqJson('/agent/actions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentKey}`, 'Idempotency-Key': 'demo-read-1' },
      body: JSON.stringify({
        action: 'read_customer',
        resource: 'customer-101',
        reason: 'Fetch customer order history',
      }),
    });
    console.log(readRes.status, readRes.body.data);

    console.log('\n--- 4. Scenario 9: refund ₹200 -> ALLOW -> EXECUTED ---');
    const smallRefund = await reqJson('/agent/actions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentKey}`, 'Idempotency-Key': 'demo-refund-200' },
      body: JSON.stringify({
        action: 'refund',
        resource: 'order-200',
        amount: 200,
        reason: 'Minor shipping delay compensation',
      }),
    });
    console.log(smallRefund.status, smallRefund.body.data);

    console.log('\n--- 5. Scenario 10: refund ₹5,000 -> PENDING ---');
    const largeRefund = await reqJson('/agent/actions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentKey}`, 'Idempotency-Key': 'demo-refund-5000' },
      body: JSON.stringify({
        action: 'refund',
        resource: 'order-5000',
        amount: 5000,
        reason: 'Damaged product refund request',
      }),
    });
    console.log(largeRefund.status, largeRefund.body.data);
    const pendingApproveId = largeRefund.body.data.requestId;

    console.log('\n--- 6. Scenario 11: Admin approves ₹5,000 refund -> EXECUTED ---');
    const approved = await reqJson(`/admin/requests/${pendingApproveId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ note: 'Verified damage photo' }),
    });
    console.log(approved.status, {
      status: approved.body.data.request.status,
      executionResult: approved.body.data.request.executionResult,
    });

    console.log('\n--- 7. Scenario 12: Separate pending request -> Admin rejects -> REJECTED ---');
    const largeRefund2 = await reqJson('/agent/actions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentKey}`, 'Idempotency-Key': 'demo-refund-7500' },
      body: JSON.stringify({
        action: 'refund',
        resource: 'order-7500',
        amount: 7500,
        reason: 'Unverified refund claim',
      }),
    });
    const pendingRejectId = largeRefund2.body.data.requestId;
    const rejected = await reqJson(`/admin/requests/${pendingRejectId}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ note: 'Missing proof of purchase' }),
    });
    console.log(rejected.status, { status: rejected.body.data.request.status });

    console.log('\n--- 8. Scenario 13: delete_database -> BLOCKED ---');
    const blocked = await reqJson('/agent/actions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentKey}`, 'Idempotency-Key': 'demo-delete-db' },
      body: JSON.stringify({
        action: 'delete_database',
        resource: 'prod-customers',
        reason: 'Cleanup attempt',
      }),
    });
    console.log(blocked.status, blocked.body.data);

    console.log('\n--- 9. Scenario 14: Duplicate Idempotency-Key -> 409 Conflict ---');
    const dup = await reqJson('/agent/actions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentKey}`, 'Idempotency-Key': 'demo-read-1' },
      body: JSON.stringify({
        action: 'read_customer',
        resource: 'customer-101',
        reason: 'Duplicate retry',
      }),
    });
    console.log(dup.status, dup.body.error);

    console.log('\n--- 10. Scenario 15: Revoke agent key -> subsequent request 403 ---');
    const revoke = await reqJson(`/agents/${agentId}/revoke`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    console.log('Revoked:', revoke.status, revoke.body.data.agent.status);

    const afterRevoke = await reqJson('/agent/actions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentKey}`, 'Idempotency-Key': 'demo-after-revoke' },
      body: JSON.stringify({
        action: 'read_customer',
        resource: 'customer-101',
        reason: 'Should fail after revocation',
      }),
    });
    console.log('Post-revoke attempt:', afterRevoke.status, afterRevoke.body.error);

    console.log('\n--- 11. Audit Log Summary ---');
    const audits = await reqJson('/admin/audit-logs?limit=10', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    console.log(`Total audit events recorded: ${audits.body.data.pagination.total}`);
  } finally {
    server.close();
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  }
}

runDemo().catch((err) => {
  console.error('Demo failed:', err);
  process.exit(1);
});
