import mongoose from 'mongoose';

const tenantRoleSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    permissionKeys: { type: [String], default: [] },
    dataScope: {
      type: {
        type: String,
        enum: ['all_business', 'assigned_branches', 'own_records'],
        default: 'all_business',
      },
      branchIds: [{ type: mongoose.Schema.Types.ObjectId }],
    },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

tenantRoleSchema.index({ businessId: 1, name: 1 }, { unique: true });

export const TenantRole = mongoose.model('TenantRole', tenantRoleSchema);

