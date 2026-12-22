import mongoose from 'mongoose';

const platformSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'global', unique: true },
    platformName: { type: String, default: 'RentFlow SaaS' },
    supportEmail: { type: String, default: 'support@rentalsaas.in' },
    supportPhone: { type: String, default: '+91 90000 00000' },
    defaultCurrency: { type: String, default: 'INR' },
    defaultTimezone: { type: String, default: 'Asia/Kolkata' },
    featureFlags: {
      enableMarketplace: { type: Boolean, default: false },
      enableCustomerApp: { type: Boolean, default: false },
      enableWhatsAppApi: { type: Boolean, default: false },
      enableTamilUi: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

export const PlatformSettings = mongoose.model('PlatformSettings', platformSettingsSchema);

