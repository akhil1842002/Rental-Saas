import { Counter } from '../models/Counter.js';

export async function nextSequenceNumber({ key, seedCountFn }) {
  const existing = await Counter.findOne({ _id: key });
  if (!existing) {
    const initialCount = typeof seedCountFn === 'function' ? Number(await seedCountFn()) || 0 : 0;
    const seedSeq = Math.max(1000, 1000 + initialCount);
    try {
      await Counter.updateOne(
        { _id: key },
        { $setOnInsert: { seq: seedSeq } },
        { upsert: true }
      );
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }
  }
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return doc.seq;
}
