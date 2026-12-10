import mongoose, { Document, Schema } from 'mongoose';

export type PolicyEffect = 'ALLOW' | 'APPROVAL' | 'BLOCK';

export interface IPolicy extends Document {
  _id: mongoose.Types.ObjectId;
  action: string;
  effect: PolicyEffect;
  autoApproveLimit: number;
  enabled: boolean;
  description: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const policySchema = new Schema<IPolicy>(
  {
    action: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    effect: {
      type: String,
      enum: ['ALLOW', 'APPROVAL', 'BLOCK'],
      required: true,
    },
    autoApproveLimit: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    enabled: {
      type: Boolean,
      required: true,
      default: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    updatedBy: {
      type: String,
      required: true,
      default: 'system-seed',
    },
  },
  {
    timestamps: true,
  }
);

export const Policy = mongoose.model<IPolicy>('Policy', policySchema);
