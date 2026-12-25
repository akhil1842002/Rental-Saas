import mongoose from 'mongoose';

const equipmentSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    name: { type: String, required: true, trim: true },
    categorySlug: { type: String, required: true, trim: true },
    subcategorySlug: { type: String, default: '' },
    brand: { type: String, default: '' },
    model: { type: String, default: '' },
    description: { type: String, default: '' },
    trackingType: {
      type: String,
      enum: ['serialized', 'quantity'],
      default: 'serialized',
    },
    totalQuantity: { type: Number, default: 1, min: 0 },
    rates: {
      hourlyPaise: { type: Number, default: 0 },
      dailyPaise: { type: Number, default: 0 },
      weeklyPaise: { type: Number, default: 0 },
      monthlyPaise: { type: Number, default: 0 },
      acrePaise: { type: Number, default: 0 },
      quantityPaise: { type: Number, default: 0 },
      customPaise: { type: Number, default: 0 },
    },
    defaultUnit: {
      type: String,
      enum: ['hour', 'day', 'week', 'month', 'acre', 'quantity', 'fixed', 'custom'],
      default: 'day',
    },
    securityDepositPaise: { type: Number, default: 0 },
    lateFeePerDayPaise: { type: Number, default: 0 },
    operatorRequired: { type: Boolean, default: false },
    fuelIncluded: { type: Boolean, default: false },
    attributes: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
    customFields: {
      type: [
        {
          key: { type: String, default: '' },
          label: { type: String, required: true, trim: true },
          value: { type: mongoose.Schema.Types.Mixed, default: '' },
        },
      ],
      default: [],
    },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
    },
  },
  { timestamps: true }
);

equipmentSchema.index({ businessId: 1, categorySlug: 1, status: 1 });
equipmentSchema.index({ businessId: 1, name: 1 });

export const Equipment = mongoose.model('Equipment', equipmentSchema);

