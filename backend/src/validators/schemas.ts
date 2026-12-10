import { z } from 'zod';

export const loginSchema = z
  .object({
    email: z.string().trim().email('Valid email is required').max(200),
    password: z.string().min(1, 'Password is required').max(200),
  })
  .strict();

export const createAgentSchema = z
  .object({
    name: z.string().trim().min(2, 'Agent name must be at least 2 characters').max(100),
    description: z.string().trim().max(500).optional().default(''),
  })
  .strict();

const MAX_AMOUNT = 100_000_000; // ₹10 crore upper bound to reject absurdly large amounts

export const submitActionSchema = z
  .object({
    action: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z][a-z0-9_]{1,63}$/, 'Action must be a valid snake_case identifier'),
    resource: z.string().trim().min(1, 'Resource is required').max(200),
    amount: z
      .number({ invalid_type_error: 'Amount must be a finite number' })
      .finite('Amount must be finite')
      .nonnegative('Amount cannot be negative')
      .max(MAX_AMOUNT, `Amount cannot exceed ${MAX_AMOUNT}`)
      .optional(),
    reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(1000),
    payload: z
      .record(z.unknown())
      .optional()
      .default({})
      .refine((val) => Object.keys(val).length <= 20, 'Payload cannot have more than 20 keys')
      .refine((val) => JSON.stringify(val).length <= 4096, 'Payload exceeds 4KB size limit'),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.action === 'refund' && data.amount === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amount'],
        message: 'Amount is required for refund actions',
      });
    }
  });

export const updatePolicySchema = z
  .object({
    effect: z.enum(['ALLOW', 'APPROVAL', 'BLOCK']).optional(),
    autoApproveLimit: z
      .number({ invalid_type_error: 'autoApproveLimit must be a number' })
      .finite()
      .nonnegative()
      .max(MAX_AMOUNT)
      .optional(),
    enabled: z.boolean().optional(),
    description: z.string().trim().min(3).max(500).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.effect !== undefined ||
      data.autoApproveLimit !== undefined ||
      data.enabled !== undefined ||
      data.description !== undefined,
    { message: 'At least one policy field must be provided' }
  );

export const rejectRequestSchema = z
  .object({
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const approveRequestSchema = z
  .object({
    note: z.string().trim().max(500).optional(),
  })
  .strict();
