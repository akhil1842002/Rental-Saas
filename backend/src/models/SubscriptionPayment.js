import mongoose from 'mongoose';

const subscriptionPaymentSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription', required: true },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan' },
    planName: { type: String, default: '' },
    transactionType: { type: String, enum: ['payment', 'refund'], default: 'payment' },
    amountPaise: { type: Number, required: true, min: 0 },
    method: { type: String, default: 'upi' },
    gateway: { type: String, default: 'razorpay_demo' },
    razorpayOrderId: { type: String, default: '' },
    razorpayPaymentId: { type: String, default: '' },
    razorpayRefundId: { type: String, default: '' },
    razorpaySignature: { type: String, default: '' },
    status: {
      type: String,
      enum: ['succeeded', 'failed', 'pending', 'processing', 'refunded', 'rejected'],
      default: 'succeeded',
    },
    adminReason: { type: String, default: '' },
    refundHistory: {
      type: [
        {
          status: { type: String, required: true },
          reason: { type: String, default: '' },
          updatedByName: { type: String, default: 'Super Admin' },
          updatedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

subscriptionPaymentSchema.index({ businessId: 1, createdAt: -1 });
subscriptionPaymentSchema.index(
  { razorpayPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      transactionType: 'payment',
      razorpayPaymentId: { $type: 'string', $gt: '' },
    },
  }
);
subscriptionPaymentSchema.index(
  { razorpayRefundId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      transactionType: 'refund',
      razorpayRefundId: { $type: 'string', $gt: '' },
    },
  }
);

export const SubscriptionPayment = mongoose.model('SubscriptionPayment', subscriptionPaymentSchema);

