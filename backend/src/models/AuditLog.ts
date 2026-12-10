import mongoose, { Document, Schema } from 'mongoose';

export type ActorType = 'AGENT' | 'ADMIN' | 'SYSTEM';

export interface IAuditLog extends Document {
  _id: mongoose.Types.ObjectId;
  requestId?: mongoose.Types.ObjectId;
  actorType: ActorType;
  actorId: string;
  event: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  previousHash: string;
  entryHash: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    requestId: {
      type: Schema.Types.ObjectId,
      ref: 'ActionRequest',
      required: false,
      index: true,
    },
    actorType: {
      type: String,
      enum: ['AGENT', 'ADMIN', 'SYSTEM'],
      required: true,
      index: true,
    },
    actorId: {
      type: String,
      required: true,
    },
    event: {
      type: String,
      required: true,
      index: true,
    },
    details: {
      type: Schema.Types.Mixed,
      default: {},
    },
    ipAddress: {
      type: String,
      required: false,
    },
    previousHash: {
      type: String,
      required: true,
    },
    entryHash: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

auditLogSchema.index({ createdAt: -1 });

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
