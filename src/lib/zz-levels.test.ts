import { describe, expect, it } from 'vitest';
import { bizTrendEngine, defaultSettings } from '@/engine/bizTrendEngine';
import { buildTradePlan } from '@/lib/analysisSnapshot';
import type { Bar } from '@/services/marketData';
function series(n: number, seed = 7): Bar[] {
  let x = seed; const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
  const out: Bar[] = []; let p = 100;
  for (let i = 0; i < n; i++) {
    const o = p; p = Math.max(5, p * (1 + (rnd() - 0.5) * 0.06));
    const c = p; out.push({ time: 1767225600 + i * 86400, open: o, high: Math.max(o, c) * (1 + rnd() * 0.02), low: Math.min(o, c) * (1 - rnd() * 0.02), close: c, volume: 1000 + rnd() * 5000 });
  }
  return out;
}
describe('tiered levels', () => {
  it('keeps L2 Buy at or below price, L1 Sell at least about 0.5 ATR above price, and invalidation within about 1 ATR of L1', () => {
    let checked = 0;
    for (let seed = 1; seed < 40; seed++) {
      const bars = series(300, seed * 13);
      for (const cut of [200, 240, 280, 300]) {
        const slice = bars.slice(0, cut);
        const engine = bizTrendEngine(slice, defaultSettings);
        if (!engine) continue;
        const plan = buildTradePlan(engine, slice, null, '1D', defaultSettings.pivLen);
        const price = engine.price;
        if (plan.l2Buy) { expect(plan.l2Buy.price).toBeLessThanOrEqual(price + 0.005); checked++; }
        if (plan.l1Buy) expect(plan.l1Buy.high).toBeLessThanOrEqual(price + 0.005);
        if (plan.l1Sell && plan.atr) expect(plan.l1Sell.price).toBeGreaterThanOrEqual(price + plan.atr * 0.5 - 0.01);
        if (plan.invalidation && plan.l1Buy && plan.atr) expect(plan.l1Buy.low - plan.invalidation.price).toBeLessThanOrEqual(plan.atr * 1.0 + 0.3);
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
});
