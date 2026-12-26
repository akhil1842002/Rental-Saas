import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', default: null },
    category: {
      type: String,
      enum: ['fuel', 'spares', 'transport', 'staff', 'food', 'shop', 'other'],
      default: 'fuel',
    },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessMember', default: null },
    staffName: { type: String, default: '', trim: true },
    title: { type: String, required: true, trim: true },
    amountPaise: { type: Number, required: true, min: 0 },
    expenseDate: { type: Date, default: Date.now },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

expenseSchema.index({ businessId: 1, expenseDate: -1 });
expenseSchema.index({ businessId: 1, bookingId: 1 });
expenseSchema.index({ businessId: 1, staffId: 1 });

export const Expense = mongoose.model('Expense', expenseSchema);

