import mongoose from 'mongoose';

const platformExpenseSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: [
        'server_hosting',
        'database',
        'whatsapp_otp',
        'sms_otp',
        'payment_gateway',
        'domain_playstore',
        'marketing',
        'other',
      ],
      default: 'server_hosting',
    },
    title: { type: String, required: true, trim: true },
    amountPaise: { type: Number, required: true, min: 0 },
    expenseDate: { type: Date, default: Date.now },
    dueDate: { type: Date, default: null },
    status: { type: String, enum: ['paid', 'pending'], default: 'paid' },
    recurringCycle: { type: String, enum: ['one_time', 'monthly', 'yearly'], default: 'one_time' },
    paidAt: { type: Date, default: null },
    reminderDayKey: { type: String, default: '' },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

platformExpenseSchema.index({ expenseDate: -1 });

export const PlatformExpense = mongoose.model('PlatformExpense', platformExpenseSchema);

