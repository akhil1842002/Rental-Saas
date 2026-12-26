import mongoose from 'mongoose';

const staffAttendanceSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessMember', required: true },
    staffName: { type: String, default: '', trim: true },
    date: { type: String, required: true, trim: true }, // YYYY-MM-DD
    status: {
      type: String,
      enum: ['present', 'half_day', 'absent'],
      required: true,
    },
    notes: { type: String, default: '', trim: true },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

staffAttendanceSchema.index({ businessId: 1, staffId: 1, date: 1 }, { unique: true });
staffAttendanceSchema.index({ businessId: 1, date: 1 });

export const StaffAttendance = mongoose.model('StaffAttendance', staffAttendanceSchema);

