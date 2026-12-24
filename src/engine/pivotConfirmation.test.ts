import { describe, expect, it } from 'vitest';
import { bizTrendEngine, defaultSettings } from './bizTrendEngine';
import { signalStats, statsCacheKey } from './signalStats';
import type { Bar } from '@/services/marketData';

describe('manual candle confirmation', () => {
  for (const pivLen of [5, 4, 3, 2]) {
    for (const bottom of [true, false]) {
      it(`${bottom ? 'Bottom Buy' : 'Top Sell'} appears after ${pivLen} candles, not before`, () => {
        const pivot = 60;
        const bars: Bar[] = Array.from({ length: pivot + pivLen + 1 }, (_, i) => ({
          time: 1700000000 + i * 900, open: 100, close: 100,
          low: i === pivot && bottom ? 50 : 99,
          high: i === pivot && !bottom ? 150 : 101, volume: 100,
        }));
        const settings = { ...defaultSettings, pivLen };
        const signal = (input: Bar[]) => bizTrendEngine(input, settings)?.signals.find(s =>
          s.time === bars[pivot]!.time && s.text.startsWith(bottom ? 'BOTTOM BUY' : 'TOP SELL'));
        expect(signal(bars.slice(0, -1))).toBeUndefined();
        expect(signal(bars)).toMatchObject({ time: bars[pivot]!.time, price: bottom ? 50 : 150 });
      });
    }
  }

  it('scores from the selected confirmation candle rather than the earlier pivot', () => {
    const bars: Bar[] = Array.from({ length: 8 }, (_, i) => ({
      time: i, open: 100, close: 100, low: 99, high: i === 3 ? 104 : 101, volume: 100,
    }));
    bars[0]!.low = 90;
    const signals = [{ time: 0, price: 90, text: 'BOTTOM BUY 90.00', kind: 'up' as const }];
    expect(signalStats(bars, signals, 2).buy.wins).toBe(1);
    expect(signalStats(bars, signals, 5).buy.wins).toBe(0);
  });

  it('keeps each confirmation count in its own daily performance cache', () => {
    const day = new Date('2026-12-24T16:29:00Z');
    const keys = [5, 4, 3, 2].map(value => statsCacheKey('stocks:SPOT:15m', value, 1.5, day));
    expect(new Set(keys).size).toBe(4);
    expect(keys.every(key => key.endsWith('2026-12-24'))).toBe(true);
  });
});