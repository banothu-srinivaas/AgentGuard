import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { getEnv } from '../src/config/env';
import { validateDemoConfig } from '../src/scripts/demo';
import { assertTransition, canTransition } from '../src/services/stateMachine';
import { evaluateAction } from '../src/services/policyEngine';
import { Policy } from '../src/models/Policy';
import { IAgent } from '../src/models/Agent';

vi.mock('../src/models/Policy', () => ({
  Policy: {
    findOne: vi.fn(),
  },
}));

const mockAgent = {
  _id: '507f1f77bcf86cd799439011',
  name: 'test-agent',
  keyPrefix: 'ag_live_test',
  status: 'ACTIVE',
} as unknown as IAgent;

describe('State Machine Unit Tests', () => {
  it('allows valid transitions from PENDING', () => {
    expect(canTransition('PENDING', 'APPROVED')).toBe(true);
    expect(canTransition('PENDING', 'REJECTED')).toBe(true);
    expect(canTransition('PENDING', 'EXPIRED')).toBe(true);
    expect(canTransition('PENDING', 'EXECUTED')).toBe(false);
  });

  it('allows valid transitions from APPROVED', () => {
    expect(canTransition('APPROVED', 'EXECUTED')).toBe(true);
    expect(canTransition('APPROVED', 'FAILED')).toBe(true);
    expect(canTransition('APPROVED', 'PENDING')).toBe(false);
  });

  it('blocks transitions from terminal states', () => {
    for (const terminal of ['REJECTED', 'EXPIRED', 'EXECUTED', 'BLOCKED', 'FAILED'] as const) {
      expect(canTransition(terminal, 'EXECUTED')).toBe(false);
      expect(canTransition(terminal, 'APPROVED')).toBe(false);
      expect(() => assertTransition(terminal, 'EXECUTED')).toThrow();
    }
  });
});

describe('Policy Engine Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fails closed (BLOCK) when policy is missing', async () => {
    vi.mocked(Policy.findOne).mockReturnValue({
      lean: vi.fn().mockResolvedValue(null),
    } as never);

    const res = await evaluateAction({
      action: 'unknown_action',
      agent: mockAgent,
      resource: 'res-1',
    });

    expect(res.decision).toBe('BLOCK');
    expect(res.riskLevel).toBe('HIGH');
  });

  it('fails closed (BLOCK) when policy is disabled', async () => {
    vi.mocked(Policy.findOne).mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'pol-1',
        action: 'read_customer',
        effect: 'ALLOW',
        autoApproveLimit: 0,
        enabled: false,
        description: 'Disabled policy',
      }),
    } as never);

    const res = await evaluateAction({
      action: 'read_customer',
      agent: mockAgent,
      resource: 'cust-1',
    });

    expect(res.decision).toBe('BLOCK');
  });

  it('allows refund at inclusive threshold (<= 500)', async () => {
    vi.mocked(Policy.findOne).mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'pol-refund',
        action: 'refund',
        effect: 'APPROVAL',
        autoApproveLimit: 500,
        enabled: true,
        description: 'Refund policy',
      }),
    } as never);

    const res = await evaluateAction({
      action: 'refund',
      amount: 500,
      agent: mockAgent,
      resource: 'order-1',
    });

    expect(res.decision).toBe('ALLOW');
    expect(res.riskLevel).toBe('LOW');
  });

  it('requires approval for refund above threshold (> 500)', async () => {
    vi.mocked(Policy.findOne).mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'pol-refund',
        action: 'refund',
        effect: 'APPROVAL',
        autoApproveLimit: 500,
        enabled: true,
        description: 'Refund policy',
      }),
    } as never);

    const res = await evaluateAction({
      action: 'refund',
      amount: 5000,
      agent: mockAgent,
      resource: 'order-1',
    });

    expect(res.decision).toBe('REQUIRES_APPROVAL');
    expect(res.riskLevel).toBe('HIGH');
  });
});

describe('Production Environment Validation Tests', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  function setValidProdEnv() {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb+srv://user:pass@cluster.mongodb.net/agentguard';
    process.env.JWT_SECRET = 'a-very-strong-production-jwt-secret-key-32-plus-chars';
    process.env.ADMIN_EMAIL = 'admin@example.com';
    process.env.ADMIN_PASSWORD = 'StrongProdPassword!123';
    process.env.FRONTEND_ORIGIN = 'https://agentguard.vercel.app';
  }

  it('accepts valid production configuration', () => {
    setValidProdEnv();
    const cfg = getEnv();
    expect(cfg.nodeEnv).toBe('production');
    expect(cfg.frontendOrigin).toBe('https://agentguard.vercel.app');
  });

  it('rejects missing MONGODB_URI in production', () => {
    setValidProdEnv();
    process.env.MONGODB_URI = '';
    expect(() => getEnv()).toThrow(/MONGODB_URI/);
  });

  it('rejects weak JWT_SECRET in production', () => {
    setValidProdEnv();
    process.env.JWT_SECRET = 'too-short';
    expect(() => getEnv()).toThrow(/JWT_SECRET/);
  });

  it('rejects missing ADMIN_EMAIL or ADMIN_PASSWORD in production', () => {
    setValidProdEnv();
    process.env.ADMIN_PASSWORD = '';
    expect(() => getEnv()).toThrow(/ADMIN_EMAIL and ADMIN_PASSWORD/);
  });

  it('rejects missing, wildcard, or invalid FRONTEND_ORIGIN in production', () => {
    setValidProdEnv();
    process.env.FRONTEND_ORIGIN = '';
    expect(() => getEnv()).toThrow(/FRONTEND_ORIGIN/);

    process.env.FRONTEND_ORIGIN = '*';
    expect(() => getEnv()).toThrow(/FRONTEND_ORIGIN/);

    process.env.FRONTEND_ORIGIN = 'not-a-valid-url';
    expect(() => getEnv()).toThrow(/Invalid FRONTEND_ORIGIN/);

    process.env.FRONTEND_ORIGIN = 'ftp://agentguard.vercel.app';
    expect(() => getEnv()).toThrow(/http or https/);
  });
});

describe('Demo Script Credential Validation Tests', () => {
  it('accepts valid explicit demo credentials', () => {
    const cfg = validateDemoConfig({
      ADMIN_EMAIL: 'Admin@Example.com',
      ADMIN_PASSWORD: 'StrongDemoPassword!123',
      JWT_SECRET: 'explicit-demo-jwt-secret-with-32-plus-characters',
    });
    expect(cfg.adminEmail).toBe('admin@example.com');
    expect(cfg.adminPassword).toBe('StrongDemoPassword!123');
  });

  it('rejects missing ADMIN_EMAIL, ADMIN_PASSWORD, or weak JWT_SECRET', () => {
    expect(() =>
      validateDemoConfig({
        ADMIN_PASSWORD: 'StrongDemoPassword!123',
        JWT_SECRET: 'explicit-demo-jwt-secret-with-32-plus-characters',
      })
    ).toThrow(/ADMIN_EMAIL/);

    expect(() =>
      validateDemoConfig({
        ADMIN_EMAIL: 'admin@example.com',
        ADMIN_PASSWORD: 'short',
        JWT_SECRET: 'explicit-demo-jwt-secret-with-32-plus-characters',
      })
    ).toThrow(/ADMIN_PASSWORD/);

    expect(() =>
      validateDemoConfig({
        ADMIN_EMAIL: 'admin@example.com',
        ADMIN_PASSWORD: 'StrongDemoPassword!123',
        JWT_SECRET: 'too-short',
      })
    ).toThrow(/JWT_SECRET/);
  });
});
