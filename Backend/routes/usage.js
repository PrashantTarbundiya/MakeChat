import express from 'express';
import { authenticate } from '../middleware/auth.js';
import UsageStats from '../models/UsageStats.js';

const router = express.Router();

// GET /api/usage - Get user's usage stats
router.get('/', authenticate, async (req, res) => {
  try {
    const usage = await UsageStats.findOne({ userId: req.userId });
    if (!usage) {
      return res.json({ stats: {}, totalMessages: 0 });
    }

    // Convert Map to plain object
    const statsObj = {};
    if (usage.stats) {
      for (const [key, value] of usage.stats) {
        statsObj[key] = {
          count: value.count || 0,
          lastUsed: value.lastUsed
        };
      }
    }

    res.json({
      stats: statsObj,
      totalMessages: usage.totalMessages || 0,
      createdAt: usage.createdAt
    });
  } catch (error) {
    console.error('Failed to fetch usage stats:', error);
    res.status(500).json({ error: 'Failed to fetch usage stats' });
  }
});

export default router;
