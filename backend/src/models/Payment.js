import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice' },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    paymentType: {
      type: String,
      enum: ['advance', 'rental', 'rental_refund', 'deposit', 'deposit_refund', 'deposit_adjustment', 'final'],
      default: 'rental',
    },
    method: {
      type: String,
      enum: ['cash', 'upi', 'bank_transfer', 'card', 'other'],
      default: 'upi',
    },
    referenceNumber: { type: String, default: '' },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    paidAt: { type: Date, default: Date.now },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

paymentSchema.index({ businessId: 1, paidAt: -1 });
paymentSchema.index({ businessId: 1, bookingId: 1 });

export const Payment = mongoose.model('Payment', paymentSchema);

