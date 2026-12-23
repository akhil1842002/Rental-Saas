import mongoose from 'mongoose';

const businessMemberSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    isOwner: { type: Boolean, default: false },
    canLogin: { type: Boolean, default: true },
    excludeFromBookingStaff: { type: Boolean, default: false },
    roleIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'TenantRole' }],
    branchIds: [{ type: mongoose.Schema.Types.ObjectId }],
    status: {
      type: String,
      enum: ['active', 'inactive', 'revoked'],
      default: 'active',
    },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

businessMemberSchema.index({ businessId: 1, userId: 1 }, { unique: true });
businessMemberSchema.index({ userId: 1, status: 1 });

export const BusinessMember = mongoose.model('BusinessMember', businessMemberSchema);

