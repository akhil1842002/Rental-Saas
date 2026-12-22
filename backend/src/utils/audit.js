import { AuditLog } from '../models/AuditLog.js';

export async function recordAudit({
  scope,
  businessId = undefined,
  actor,
  action,
  targetType,
  targetId = '',
  details = {},
}) {
  try {
    await AuditLog.create({
      scope,
      businessId,
      actorId: actor._id,
      actorName: actor.name || '',
      action,
      targetType,
      targetId: String(targetId || ''),
      details,
    });
  } catch {
    // Audit logging should not crash non-critical paths if DB is temporarily busy
  }
}

