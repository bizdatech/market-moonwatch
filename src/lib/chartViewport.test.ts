import { describe, expect, it } from 'vitest';
import { anchoredRange, latestCandleRange } from './chartViewport';

describe('Chart navigation', () => {
  it('opens at the latest candle even with deep history', () => {
    const range = latestCandleRange(3000);
    expect(range).toEqual({ from: 2909, to: 3059 });
    expect((2999 - range.from) / (range.to - range.from)).toBe(0.6);
  });
  it('also centers short datasets instead of leaving the latest candle at the edge', () => {
    expect(latestCandleRange(20)).toEqual({ from: 1, to: 31 });
  });
  it('keeps historical viewing anchored when older candles are loaded', () => {
    expect(anchoredRange({ from: 100, to: 200 }, 500)).toEqual({ from: 600, to: 700 });
  });
});