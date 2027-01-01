import { describe, expect, it } from 'vitest';
import { nearestIndicator, type IndicatorSegment } from './indicatorHitTest';

const ema: IndicatorSegment = { name: 'EMA 21', color: 'pink', a: { x: 10, y: 100 }, b: { x: 30, y: 120 } };
describe('Indicator pointer recognition', () => {
  it('identifies the interpolated line with a 12 pixel finger tolerance', () => {
    expect(nearestIndicator([ema], 20, 122)).toMatchObject({ name: 'EMA 21', y: 110 });
  });
  it('falls back to cursor price in open space', () => {
    expect(nearestIndicator([ema], 20, 123)).toBeNull();
  });
  it('chooses the closest line when indicators overlap', () => {
    const slow = { ...ema, name: 'EMA 50', a: { x: 10, y: 105 }, b: { x: 30, y: 125 } };
    expect(nearestIndicator([ema, slow], 20, 114)?.name).toBe('EMA 50');
  });
  it('never extends a line into blank future space or hidden indicators', () => {
    expect(nearestIndicator([ema], 31, 120)).toBeNull();
    expect(nearestIndicator([], 20, 110)).toBeNull();
  });
});