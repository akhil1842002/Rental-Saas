import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    scope: { type: String, enum: ['platform', 'tenant'], required: true },
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business' },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, default: '' },
    action: { type: String, required: true },
    targetType: { type: String, required: true },
    targetId: { type: String, default: '' },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

auditLogSchema.index({ scope: 1, createdAt: -1 });
auditLogSchema.index({ businessId: 1, createdAt: -1 });

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);

