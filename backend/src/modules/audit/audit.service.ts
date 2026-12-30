import { ClientSession } from 'mongoose';
import { IUser } from '../../models/user.model';
import { AuditLogModel } from '../../models/audit-log.model';

export interface AuditEntry {
  actor: IUser;
  action: string;
  entity: string;
  entityId: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  ip?: string;
}

/** Writes `auditLogs` (SR10). Callers pass only non-secret fields. */
export class AuditService {
  static async record(entry: AuditEntry, session?: ClientSession): Promise<void> {
    const auditLog = new AuditLogModel({
      actorId: entry.actor._id,
      actorRole: entry.actor.role,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      before: entry.before,
      after: entry.after,
      ip: entry.ip,
      at: new Date(),
    });
    if (session) {
      await auditLog.save({ session });
      return;
    }
    await auditLog.save();
  }
}
