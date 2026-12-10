import mongoose, { Document, Schema } from 'mongoose';

export type AgentStatus = 'ACTIVE' | 'REVOKED';

export interface IAgent extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  apiKeyHash: string;
  keyPrefix: string;
  status: AgentStatus;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const agentSchema = new Schema<IAgent>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    apiKeyHash: {
      type: String,
      required: true,
      select: false,
    },
    keyPrefix: {
      type: String,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'REVOKED'],
      default: 'ACTIVE',
      required: true,
    },
    lastUsedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.apiKeyHash;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.apiKeyHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const Agent = mongoose.model<IAgent>('Agent', agentSchema);
