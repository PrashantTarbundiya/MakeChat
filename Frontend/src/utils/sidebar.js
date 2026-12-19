export const defaultWidth = 288;
export const minWidth = 232;
export const maxWidth = 440;
export const widthKey = 'makechat.sidebar.width';

export function sidebarWidth(value) {
  const width = Number(value);
  if (!Number.isFinite(width) || !width) return defaultWidth;
  return Math.round(Math.max(minWidth, Math.min(maxWidth, width)));
}

export function readWidth() {
  try { return sidebarWidth(localStorage.getItem(widthKey)); }
  catch { return defaultWidth; }
}

export function groupChats(chats, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = days => new Date(start.getFullYear(), start.getMonth(), start.getDate() - days);
  const yesterday = daysAgo(1), week = daysAgo(6), month = daysAgo(29);
  const groups = new Map([['Pinned', []]]);
  for (const chat of chats) {
    const date = new Date(chat.updatedAt || chat.createdAt);
    const label = chat.pinned ? 'Pinned' : date >= start ? 'Today' : date >= yesterday ? 'Yesterday'
      : date >= week ? 'Last 7 days' : date >= month ? 'Last 30 days'
      : Number.isNaN(date.getTime()) ? 'Older' : date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(chat);
  }
  return [...groups].filter(([, items]) => items.length);
}
