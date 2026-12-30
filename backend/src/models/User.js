import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    googleId: { type: String, trim: true, sparse: true },
    passwordHash: { type: String, required: true },
    userType: {
      type: String,
      enum: ['super_admin', 'platform_staff', 'business_owner', 'business_employee'],
      default: 'business_owner',
    },
    platformPermissions: { type: [String], default: [] },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
    },
    preferredLanguage: {
      type: String,
      enum: ['en', 'ta', 'ml'],
      default: 'en',
    },
    isWhatsappNumber: { type: Boolean, default: true },
    otpChannel: { type: String, enum: ['whatsapp', 'sms'], default: 'whatsapp' },
    expoPushTokens: { type: [String], default: [] },
    resetOtp: {
      codeHash: { type: String, default: '' },
      expiresAt: { type: Date },
      attempts: { type: Number, default: 0 },
    },
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

userSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: 'string', $gt: '' } } }
);

export const User = mongoose.model('User', userSchema);

