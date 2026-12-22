import mongoose from 'mongoose';

const businessSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    primaryCategorySlug: { type: String, required: true, default: 'construction-equipment' },
    address: { type: String, trim: true, default: '' },
    town: { type: String, trim: true, default: '' },
    district: { type: String, trim: true, default: 'Kanyakumari' },
    state: { type: String, trim: true, default: 'Tamil Nadu' },
    pinCode: { type: String, trim: true, default: '' },
    gstin: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: ['pending', 'active', 'suspended'],
      default: 'pending',
    },
    suspensionReason: { type: String, default: '' },
    settings: {
      invoicePrefix: { type: String, default: 'INV' },
      bookingPrefix: { type: String, default: 'BK' },
      defaultLanguage: { type: String, enum: ['en', 'ta'], default: 'en' },
      currency: { type: String, default: 'INR' },
      timezone: { type: String, default: 'Asia/Kolkata' },
      termsAndConditions: {
        type: String,
        default: 'Equipment must be returned in good working condition. Late fees apply per day.',
      },
    },
    customBookingFields: {
      type: [
        {
          key: { type: String, required: true },
          label: { type: String, required: true },
          type: { type: String, enum: ['text', 'number', 'date', 'boolean'], default: 'text' },
          required: { type: Boolean, default: false },
          enabled: { type: Boolean, default: true },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

businessSchema.index({ status: 1, createdAt: -1 });
businessSchema.index({ primaryCategorySlug: 1 });

export const Business = mongoose.model('Business', businessSchema);

