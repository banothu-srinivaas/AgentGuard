import bcrypt from 'bcryptjs';
import { getEnv } from '../config/env';
import { AdminUser } from '../models/AdminUser';
import { Policy, PolicyEffect } from '../models/Policy';

export interface DefaultPolicyDef {
  action: string;
  effect: PolicyEffect;
  autoApproveLimit: number;
  enabled: boolean;
  description: string;
}

export const DEFAULT_POLICIES: DefaultPolicyDef[] = [
  {
    action: 'read_customer',
    effect: 'ALLOW',
    autoApproveLimit: 0,
    enabled: true,
    description: 'Read non-sensitive customer profile details (simulated).',
  },
  {
    action: 'send_email',
    effect: 'ALLOW',
    autoApproveLimit: 0,
    enabled: true,
    description: 'Send transactional customer email notification (simulated).',
  },
  {
    action: 'refund',
    effect: 'APPROVAL',
    autoApproveLimit: 500,
    enabled: true,
    description: 'Issue customer refund; amounts up to ₹500 auto-approve, above ₹500 require human approval.',
  },
  {
    action: 'delete_customer',
    effect: 'APPROVAL',
    autoApproveLimit: 0,
    enabled: true,
    description: 'Delete customer record; always requires administrator approval.',
  },
  {
    action: 'delete_database',
    effect: 'BLOCK',
    autoApproveLimit: 0,
    enabled: true,
    description: 'Destructive database deletion is strictly prohibited by policy.',
  },
];

export async function seedDefaultPolicies(): Promise<void> {
  for (const policyDef of DEFAULT_POLICIES) {
    await Policy.updateOne(
      { action: policyDef.action },
      { $setOnInsert: { ...policyDef, updatedBy: 'system-seed' } },
      { upsert: true }
    );
  }
}

export async function seedAdminUser(email?: string, password?: string): Promise<boolean> {
  const env = getEnv();
  const targetEmail = (email || env.adminEmail).trim().toLowerCase();
  const targetPassword = password || env.adminPassword;

  if (!targetEmail || !targetPassword) {
    return false;
  }

  const existing = await AdminUser.findOne({ email: targetEmail });
  if (existing) {
    return false;
  }

  const passwordHash = await bcrypt.hash(targetPassword, 12);
  await AdminUser.create({
    email: targetEmail,
    passwordHash,
    role: 'ADMIN',
  });
  return true;
}
