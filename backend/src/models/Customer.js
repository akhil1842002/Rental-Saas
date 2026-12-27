import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, default: '', trim: true },
    isWhatsappNumber: { type: Boolean, default: true },
    alternatePhone: { type: String, default: '' },
    email: { type: String, default: '', lowercase: true, trim: true },
    customerType: {
      type: String,
      enum: ['individual', 'business', 'contractor', 'institution'],
      default: 'individual',
    },
    companyName: { type: String, default: '' },
    gstin: { type: String, default: '' },
    address: { type: String, default: '' },
    town: { type: String, default: '' },
    pinCode: { type: String, default: '' },
    notes: { type: String, default: '' },
    outstandingPaise: { type: Number, default: 0 },
    totalBookings: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  },
  { timestamps: true }
);

customerSchema.index(
  { businessId: 1, phone: 1 },
  { unique: true, partialFilterExpression: { phone: { $gt: '' } } }
);
customerSchema.index({ businessId: 1, name: 1 });

export const Customer = mongoose.model('Customer', customerSchema);

