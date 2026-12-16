import mongoose from 'mongoose';

const rateLimitSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
  },
  type: {
    type: String,
    required: true, // e.g. 'FORGOT_PASSWORD'
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 86400 // expires after 24 hours (86400 seconds)
  }
});

rateLimitSchema.index({ email: 1, type: 1, createdAt: -1 });

export default mongoose.models.RateLimit || mongoose.model('RateLimit', rateLimitSchema);
