export const historyOrder = { updatedAt: -1, _id: -1 };

export function historyPage(userId, { cursor, limit = '40', q = '' }) {
  if (typeof limit !== 'string' || !/^[1-9]\d{0,2}$/.test(limit) ||
      typeof q !== 'string' || q.length > 256) return null;

  const filter = { userId };
  if (q.trim()) {
    // A literal substring, including punctuation, as in the original sidebar.
    filter.title = { $regex: q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  }
  if (cursor !== undefined) {
    if (typeof cursor !== 'string' || !/^\d{1,15}:[a-fA-F0-9]{24}$/.test(cursor)) return null;
    const [time, id] = cursor.split(':');
    const updatedAt = new Date(Number(time));
    filter.$or = [{ updatedAt: { $lt: updatedAt } }, { updatedAt, _id: { $lt: id } }];
  }
  return { filter, size: Math.min(Number(limit), 100) };
}

export function historyResult(rows, size) {
  const items = rows.slice(0, size);
  const last = items.at(-1);
  const nextCursor = rows.length > size ? `${last.updatedAt.getTime()}:${last._id}` : null;
  return { items, nextCursor };
}
