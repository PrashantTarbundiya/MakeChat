export const weeks = ['May 4', 'May 11', 'May 18', 'May 25', 'Jun 1', 'Jun 8'];
export const counts = [84, 116, 102, 148, 135, 192];
export const points = counts.map((n, i) => [30 + i * 80, 140 - n * 0.64]);
export const line = points.map(([x, y], i) => {
  if (!i) return 'M' + x + ' ' + y;
  const [prevX, prevY] = points[i - 1];
  return `C${prevX + 36} ${prevY} ${x - 36} ${y} ${x} ${y}`;
}).join(' ');
