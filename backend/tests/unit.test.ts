import { describe, expect, it, vi, beforeEach } from 'vitest';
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
