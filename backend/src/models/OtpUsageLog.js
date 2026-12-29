import mongoose from 'mongoose';

const otpUsageLogSchema = new mongoose.Schema(
  {
    phone: { type: String, required: true, trim: true },
    channel: { type: String, enum: ['whatsapp', 'sms'], required: true },
    purpose: { type: String, enum: ['login', 'register', 'reset_password', 'phone_change'], default: 'login' },
    provider: {
      type: String,
      enum: ['meta_whatsapp', '2factor', 'fast2sms', 'msg91', 'twilio', 'demo'],
      default: 'demo',
    },
    status: { type: String, enum: ['sent', 'failed'], default: 'sent' },
    estimatedCostPaise: { type: Number, default: 0 },
    errorMessage: { type: String, default: '' },
  },
  { timestamps: true }
);

otpUsageLogSchema.index({ createdAt: -1, channel: 1 });

export const OtpUsageLog = mongoose.model('OtpUsageLog', otpUsageLogSchema);

