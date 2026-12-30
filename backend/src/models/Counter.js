import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 1000 },
  },
  { versionKey: false }
);

export const Counter = mongoose.model('Counter', counterSchema);
