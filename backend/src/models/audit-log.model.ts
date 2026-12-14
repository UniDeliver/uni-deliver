import mongoose, { Document, Schema } from 'mongoose';
import { Role } from '@unideliver/shared';

/** `auditLogs` collection (architecture.md §8.7, SR10). Never store tokens, codes or passwords. */
export interface IAuditLog extends Document {
  actorId: mongoose.Types.ObjectId;
  actorRole: Role;
  action: string;
  entity: string;
  entityId: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  at: Date;
  ip?: string;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: { type: String, enum: Object.values(Role), required: true },
    action: { type: String, required: true },
    entity: { type: String, required: true },
    entityId: { type: String, required: true },
    before: { type: Schema.Types.Mixed },
    after: { type: Schema.Types.Mixed },
    at: { type: Date, default: () => new Date(), required: true },
    ip: { type: String },
  },
  { versionKey: false, collection: 'auditLogs' },
);

AuditLogSchema.index({ entity: 1, entityId: 1, at: -1 });
AuditLogSchema.index({ actorId: 1, at: -1 });

export const AuditLogModel = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
