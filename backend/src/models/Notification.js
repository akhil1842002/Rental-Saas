import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    scope: {
      type: String,
      enum: ['platform', 'tenant'],
      required: true,
    },
    businessId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Business',
      default: null,
    },
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    type: { type: String, default: 'info' },
    isRead: { type: Boolean, default: false },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

notificationSchema.index({ scope: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ businessId: 1, isRead: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);

