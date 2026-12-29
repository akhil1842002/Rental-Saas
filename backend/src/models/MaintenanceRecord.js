import mongoose from 'mongoose';

const maintenanceRecordSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    equipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Equipment', required: true },
    assetId: { type: mongoose.Schema.Types.ObjectId, ref: 'EquipmentAsset' },
    assetIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'EquipmentAsset' }], default: [] },
    quantity: { type: Number, default: 1, min: 1 },
    returnedQuantity: { type: Number, default: 0, min: 0 },
    customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    recordType: { type: String, enum: ['scheduled', 'breakdown'], default: 'scheduled' },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    priority: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
    scheduledDate: { type: Date, default: Date.now },
    expectedReturnDate: { type: Date },
    completedDate: { type: Date },
    serviceProvider: { type: String, default: '' },
    costPaise: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['reported', 'in_progress', 'waiting_parts', 'completed'],
      default: 'reported',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

maintenanceRecordSchema.index({ businessId: 1, status: 1, scheduledDate: 1 });

export const MaintenanceRecord = mongoose.model('MaintenanceRecord', maintenanceRecordSchema);

