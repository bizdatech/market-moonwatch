export type IndicatorSegment = {
  name: string;
  color: string;
  a: { x: number; y: number };
  b: { x: number; y: number };
};

/** Pick the nearest visible line within 12 CSS pixels, not the crosshair's snapped candle. */
export function nearestIndicator(segments: IndicatorSegment[], x: number, y: number, radius = 12) {
  let nearest: { name: string; color: string; y: number; distance: number } | null = null;
  for (const segment of segments) {
    const { a, b } = segment;
    if (x < Math.min(a.x, b.x) || x > Math.max(a.x, b.x)) continue;
    const fraction = a.x === b.x ? 0 : (x - a.x) / (b.x - a.x);
    const lineY = a.y + (b.y - a.y) * fraction;
    const distance = Math.abs(y - lineY);
    if (Number.isFinite(distance) && distance <= radius && (!nearest || distance < nearest.distance)) {
      nearest = { name: segment.name, color: segment.color, y: lineY, distance };
    }
  }
  return nearest;
}