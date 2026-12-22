import mongoose from 'mongoose';

const staffSalarySchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessMember', required: true, index: true },
    staffName: { type: String, required: true, trim: true },
    amountPaise: { type: Number, required: true, min: 1 },
    paidDate: { type: Date, required: true, default: Date.now },
    payoutType: {
      type: String,
      enum: ['salary', 'advance', 'off_season', 'bonus', 'other'],
      default: 'salary',
    },
    note: { type: String, default: '', trim: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

staffSalarySchema.index({ businessId: 1, paidDate: -1 });
staffSalarySchema.index({ businessId: 1, staffId: 1, paidDate: -1 });

export const StaffSalary = mongoose.model('StaffSalary', staffSalarySchema);

