/** Keep the latest candle around the middle with room for projected levels. */
export function latestCandleRange(count: number) {
  const span = Math.max(30, Math.min(count, 150));
  const last = Math.max(0, count - 1);
  return { from: last - span * 0.6, to: last + span * 0.4 };
}

/** Preserve the same historical candle when a refresh prepends older history. */
export function anchoredRange(range: { from: number; to: number }, shift: number) {
  return { from: range.from + shift, to: range.to + shift };
}