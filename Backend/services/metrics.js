import mongoose from 'mongoose';
import { Job } from './jobs.js';
const schema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, required: true },
  model: String,
  ok: Boolean,
  input: Number,
  output: Number,
  elapsed: Number,
  backup: Boolean,
  at: { type: Date, default: Date.now, expires: 90 * 86400 },
});
schema.index({ owner: 1, at: -1 });
export const Metric = mongoose.model('ChatMetric', schema);
export function recordMetric(owner, values) {
  if (!owner || mongoose.connection.readyState !== 1) return;
  Metric.create({ owner, ...values }).catch(() => console.warn('Usage counters unavailable'));
}
export async function analytics(userId, days) {
  const owner = new mongoose.Types.ObjectId(userId);
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - days + 1);
  const totals = {
    count: { $sum: 1 },
    input: { $sum: '$input' },
    output: { $sum: '$output' },
    milliseconds: { $avg: '$elapsed' },
    failures: { $sum: { $cond: ['$ok', 0, 1] } },
    fallbacks: { $sum: { $cond: ['$backup', 1, 0] } },
  };
  const [[chat], jobs] = await Promise.all([
    Metric.aggregate([
      { $match: { owner, at: { $gte: since } } },
      {
        $facet: {
          days: [
            { $group: { _id: { $dateToString: { date: '$at', format: '%Y-%m-%d' } }, ...totals } },
            { $sort: { _id: 1 } },
          ],
          models: [{ $group: { _id: '$model', ...totals } }, { $sort: { count: -1 } }],
        },
      },
    ]),
    Job.aggregate([
      { $match: { owner, createdAt: { $gte: since } } },
      { $group: { _id: '$status', count: { $sum: 1 }, tokens: { $sum: '$tokens' } } },
    ]),
  ]);
  return { ...chat, jobs };
}
