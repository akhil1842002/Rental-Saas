import mongoose from 'mongoose';

const otpCodeSchema = new mongoose.Schema(
  {
    phone: { type: String, required: true, trim: true, index: true },
    purpose: { type: String, enum: ['login', 'register', 'phone_change'], default: 'login' },
    channel: { type: String, enum: ['whatsapp', 'sms'], default: 'sms' },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: true }
);

export const OtpCode = mongoose.model('OtpCode', otpCodeSchema);

