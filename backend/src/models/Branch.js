import mongoose from 'mongoose';

const branchSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, default: '' },
    phone: { type: String, default: '' },
    address: { type: String, default: '' },
    town: { type: String, default: '' },
    district: { type: String, default: '' },
    isMain: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

branchSchema.index({ businessId: 1, name: 1 }, { unique: true });

export const Branch = mongoose.model('Branch', branchSchema);

