import mongoose from 'mongoose';

const equipmentAssetSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    equipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Equipment', required: true },
    assetCode: { type: String, required: true, trim: true },
    serialNumber: { type: String, default: '' },
    registrationNumber: { type: String, default: '' },
    condition: {
      type: String,
      enum: ['excellent', 'good', 'fair', 'needs_repair'],
      default: 'good',
    },
    meterReading: { type: Number, default: 0 },
    dailyPaise: { type: Number, default: null },
    status: {
      type: String,
      enum: ['available', 'reserved', 'dispatched', 'rented', 'maintenance', 'inactive'],
      default: 'available',
    },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

equipmentAssetSchema.index({ businessId: 1, assetCode: 1 }, { unique: true });
equipmentAssetSchema.index({ businessId: 1, equipmentId: 1, status: 1 });

export const EquipmentAsset = mongoose.model('EquipmentAsset', equipmentAssetSchema);

