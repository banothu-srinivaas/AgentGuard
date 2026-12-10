import mongoose, { Document, Schema } from 'mongoose';

export type PolicyDecision = 'ALLOW' | 'REQUIRES_APPROVAL' | 'BLOCK';
export type RequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXECUTED'
  | 'BLOCKED'
  | 'FAILED'
  | 'EXPIRED';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface IActionRequest extends Document {
  _id: mongoose.Types.ObjectId;
  agentId: mongoose.Types.ObjectId;
  action: string;
  resource: string;
  amount?: number;
  reason: string;
  payload: Record<string, unknown>;
  decision: PolicyDecision;
  status: RequestStatus;
  decisionReason: string;
  riskLevel: RiskLevel;
  idempotencyKey: string;
  expiresAt?: Date;
  reviewedBy?: string;
  reviewedAt?: Date;
  executionResult?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const actionRequestSchema = new Schema<IActionRequest>(
  {
    agentId: {
      type: Schema.Types.ObjectId,
      ref: 'Agent',
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    resource: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    amount: {
      type: Number,
      min: 0,
      required: false,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    payload: {
      type: Schema.Types.Mixed,
      default: {},
    },
    decision: {
      type: String,
      enum: ['ALLOW', 'REQUIRES_APPROVAL', 'BLOCK'],
      required: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED', 'EXECUTED', 'BLOCKED', 'FAILED', 'EXPIRED'],
      required: true,
      index: true,
    },
    decisionReason: {
      type: String,
      required: true,
    },
    riskLevel: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH'],
      required: true,
      default: 'MEDIUM',
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    reviewedBy: {
      type: String,
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    executionResult: {
      type: Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Unique compound index to enforce idempotency per agent atomically
actionRequestSchema.index({ agentId: 1, idempotencyKey: 1 }, { unique: true });
actionRequestSchema.index({ createdAt: -1 });

export const ActionRequest = mongoose.model<IActionRequest>('ActionRequest', actionRequestSchema);
