import mongoose from 'mongoose';

const bookingItemSchema = new mongoose.Schema(
  {
    equipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Equipment', required: true },
    equipmentName: { type: String, required: true },
    assetId: { type: mongoose.Schema.Types.ObjectId, ref: 'EquipmentAsset' },
    assetCode: { type: String, default: '' },
    quantity: { type: Number, default: 1, min: 1 },
    rentalUnit: {
      type: String,
      enum: ['hour', 'day', 'week', 'month', 'acre', 'quantity', 'fixed', 'custom'],
      default: 'day',
    },
    duration: { type: Number, required: true, min: 0.01 },
    returnedQuantity: { type: Number, default: 0, min: 0 },
    unitRatePaise: { type: Number, required: true, min: 0 },
    lineTotalPaise: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    bookingNumber: { type: String, required: true },
    isQuotation: { type: Boolean, default: false },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    customerName: { type: String, required: true },
    customerPhone: { type: String, default: '' },
    items: { type: [bookingItemSchema], required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    deliveryMode: { type: String, enum: ['pickup', 'delivery'], default: 'pickup' },
    siteLocation: { type: String, default: '' },
    operatorRequired: { type: Boolean, default: false },
    assignedOperator: { type: String, default: '' },
    pricing: {
      rentalSubtotalPaise: { type: Number, default: 0 },
      deliveryChargePaise: { type: Number, default: 0 },
      operatorChargePaise: { type: Number, default: 0 },
      discountPaise: { type: Number, default: 0 },
      taxPaise: { type: Number, default: 0 },
      extraChargesPaise: { type: Number, default: 0 },
      totalAmountPaise: { type: Number, default: 0 },
      securityDepositPaise: { type: Number, default: 0 },
      advancePaidPaise: { type: Number, default: 0 },
      paidAmountPaise: { type: Number, default: 0 },
      balancePaise: { type: Number, default: 0 },
    },
    additionalCharges: [
      {
        label: { type: String, required: true, trim: true },
        amountPaise: { type: Number, required: true, min: 0 },
        staffPayoutPaise: { type: Number, min: 0 },
        staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessMember' },
        staffName: { type: String, default: '' },
        addedAt: { type: Date, default: Date.now },
      },
    ],
    status: {
      type: String,
      enum: ['quotation', 'confirmed', 'dispatched', 'active', 'returned', 'completed', 'cancelled'],
      default: 'confirmed',
    },
    dispatchInfo: {
      dispatchedAt: { type: Date },
      startMeterReading: { type: Number },
      fuelLevel: { type: String, default: '' },
      checklistPassed: { type: Boolean, default: false },
      notes: { type: String, default: '' },
      isTimerPaused: { type: Boolean, default: false },
      pausedAt: { type: Date },
      totalPausedMs: { type: Number, default: 0 },
      customAttributes: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    returnInfo: {
      returnedAt: { type: Date },
      endMeterReading: { type: Number },
      condition: { type: String, default: 'good' },
      damageDescription: { type: String, default: '' },
      damageChargePaise: { type: Number, default: 0 },
      lateFeePaise: { type: Number, default: 0 },
      depositRefundedPaise: { type: Number, default: 0 },
      depositDeductedPaise: { type: Number, default: 0 },
      checklistPassed: { type: Boolean, default: false },
      notes: { type: String, default: '' },
      customAttributes: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    partialReturns: {
      type: [
        {
          returnedAt: { type: Date, default: Date.now },
          items: [
            {
              equipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Equipment' },
              equipmentName: { type: String, default: '' },
              quantityReturned: { type: Number, required: true, min: 1 },
            },
          ],
          condition: { type: String, default: 'good' },
          damageDescription: { type: String, default: '' },
          damageChargePaise: { type: Number, default: 0 },
          lateFeePaise: { type: Number, default: 0 },
          notes: { type: String, default: '' },
        },
      ],
      default: [],
    },
    notes: { type: String, default: '' },
    customAttributes: { type: mongoose.Schema.Types.Mixed, default: {} },
    remindersSent: {
      pickupDayKey: { type: String, default: '' },
      returnDayKey: { type: String, default: '' },
      overdueDayKey: { type: String, default: '' },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

bookingSchema.index({ businessId: 1, bookingNumber: 1 }, { unique: true });
bookingSchema.index({ businessId: 1, status: 1, startDate: 1 });
bookingSchema.index({ businessId: 1, 'items.assetId': 1, startDate: 1, endDate: 1 });

export const Booking = mongoose.model('Booking', bookingSchema);

