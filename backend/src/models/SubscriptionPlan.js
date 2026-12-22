import mongoose from 'mongoose';

const subscriptionPlanSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    monthlyPricePaise: { type: Number, required: true },
    annualPricePaise: { type: Number, required: true },
    trialDays: { type: Number, default: 14 },
    limits: {
      maxEquipment: { type: Number, default: 25 },
      maxAssets: { type: Number, default: 100 },
      maxStaff: { type: Number, default: 3 },
      maxBranches: { type: Number, default: 1 },
    },
    features: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
    displayOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const SubscriptionPlan = mongoose.model('SubscriptionPlan', subscriptionPlanSchema);

