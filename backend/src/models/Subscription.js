import mongoose from 'mongoose';

const subscriptionSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, unique: true },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true },
    billingCycle: { type: String, enum: ['monthly', 'annual', 'trial'], default: 'trial' },
    status: {
      type: String,
      enum: ['trialing', 'active', 'expiring', 'expired', 'cancelled', 'suspended'],
      default: 'trialing',
    },
    startDate: { type: Date, required: true },
    renewalDate: { type: Date, required: true },
    amountPaise: { type: Number, default: 0 },
    entitlements: {
      maxEquipment: { type: Number },
      maxAssets: { type: Number },
      maxStaff: { type: Number },
      maxBranches: { type: Number },
    },
  },
  { timestamps: true }
);

subscriptionSchema.index({ status: 1, renewalDate: 1 });

export const Subscription = mongoose.model('Subscription', subscriptionSchema);

