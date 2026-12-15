import { describe, expect, it } from 'vitest';
import { bizTrendEngine, defaultSettings } from '@/engine/bizTrendEngine';
import { buildTradePlan } from '@/lib/analysisSnapshot';
import { formatStockBrief, LEVEL_WINDOW_ATR, pickLevel } from '@/lib/stockBrief';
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
        if (plan.invalidation) expect(plan.invalidation.price).toBeGreaterThanOrEqual(price * 0.85 - 0.01);
        if (plan.invalidation && plan.l1Buy) expect(plan.invalidation.price).toBeLessThan(plan.l1Buy.low);
        if (plan.support && plan.atr) expect(price - plan.support.price).toBeLessThanOrEqual(plan.atr * LEVEL_WINDOW_ATR + 0.01);
        if (plan.resistance && plan.atr) expect(plan.resistance.price - price).toBeLessThanOrEqual(plan.atr * LEVEL_WINDOW_ATR + 0.01);
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
});

// WDCX-like daily candles after the split adjustment: [time, open, high, low, close, volume].
const WDCX: [number, number, number, number, number, number][] = [[1790083800,65.44,75.96,64.88,72.96,812100],[1790170200,72.24,76.26,66.8,75.92,347950],[1790256600,72.68,73.24,68,68.4,363350],[1790343000,69.96,71.72,67.52,70.04,349550],[1790602200,68,71.08,62.7,68.96,284325],[1790688600,71.8,72.8,67.12,69.08,255625],[1790775000,69.56,72.2,66.8,69.52,277175],[1790861400,68.4,72.12,65,71.68,364125],[1790947800,59.4,60.82,51.42,57.24,4612525],[1791207000,60.96,65.98,60.92,64.12,2231450],[1791293400,59.96,60.84,54.2,55.52,2808975],[1791379800,52.72,54.88,51.68,53.92,996825],[1791466200,52.28,54.4,49.88,50.8,1064800],[1791552600,51.72,51.88,48.8,51.48,602875],[1791811800,49.8,50.36,48.62,48.88,570100],[1791898200,41.64,47.77,41.6,47.08,761350],[1791984600,44.84,47.6,42.8,43,576775],[1792071000,38.52,41.4,36.45,41.24,839950],[1792157400,39,39.52,35.68,35.68,520275],[1792416600,37.8,40.8,37.68,39.96,736300],[1792503000,39.12,43.02,37.68,42.6,985850],[1792589400,46.4,46.76,43.36,46,563125],[1792675800,42.64,43.24,38.68,40.12,1044625],[1792762200,38,41.44,36.76,37.56,1152725],[1793021400,38.12,42.04,36.92,40.28,598425],[1793107800,41.04,47.56,40.92,45.84,839375],[1793194200,46.64,49.84,44.6,49.72,636075],[1793280600,48.04,51.08,47.64,49.32,456950],[1793367000,42,44.96,40.88,41.96,429300],[1793629800,42.76,42.76,35.12,35.76,385700],[1793716200,38.28,40.12,36.5,37.44,268750],[1793802600,34.32,37.84,32.02,32.4,619775],[1793889000,28.68,28.68,20.68,21.16,1220725],[1793975400,24.36,24.4,19.76,20.48,1217875],[1794234600,21.64,25.14,21.48,24.6,1076450],[1794321000,23.44,25.44,22.28,24.44,1218850],[1794407400,27.88,29.48,26.64,28.32,1198725],[1794493800,26.04,29,25.28,28.12,649750],[1794580200,27.36,28.16,23.73,25.24,367425],[1794839400,22.64,23.88,21.88,22.72,434225],[1794925800,23.4,24,21.32,23.16,429750],[1795012200,24.4,25,22.52,23.96,562175],[1795098600,26.76,28.56,24.6,25.36,1683575],[1795185000,23.64,24,18.56,19.24,933750],[1795444200,25.6,26.16,23.6,24.56,526600],[1795530600,22.72,23.12,20.04,20.72,575000],[1795617000,18,20.59,16.36,20.48,629850],[1795789800,22.36,23.48,21.4,23.46,323450],[1796049000,26.24,28.56,26,28.18,1075200],[1796135400,29.92,30.96,27.45,30.84,672750],[1796221800,29.48,32.21,28.24,28.28,432450],[1796308200,29.04,31.4,28.52,29.48,520475],[1796394600,26.48,28.08,25,26.92,412625],[1796653800,24.2,24.32,22.56,23.96,550325],[1796740200,24.32,24.84,22.44,23.92,327825],[1796826600,23.4,26.66,23.27,26.6,399600],[1796913000,25.36,27.64,23.44,23.52,420250],[1796999400,23.64,25.04,22.48,24.7,279725],[1797258600,24.48,28.47,24.48,26.56,633475],[1797345000,26.95,29.22,26.59,27.99,189428]];
const wdcxBars: Bar[] = WDCX.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));

describe('level picker window', () => {
  it('uses a 3 ATR window', () => { expect(LEVEL_WINDOW_ATR).toBe(3); });
  it('picks the nearer WDCX supports 22.44 or 26.59, never the older 16.36 low', () => {
    const engine = bizTrendEngine(wdcxBars, defaultSettings)!;
    const plan = buildTradePlan(engine, wdcxBars, null, '1D', defaultSettings.pivLen);
    const price = engine.price; const atr = plan.atr!;
    expect(price).toBeCloseTo(27.99, 2);
    expect([22.44, 26.59]).toContain(plan.support!.price);
    expect(plan.support!.price).not.toBe(16.36);
    expect(plan.l1Buy!.low).toBeGreaterThan(20);
    expect(plan.l2Buy!.price).toBeLessThanOrEqual(price + 0.005);
    expect(plan.l1Sell!.price).toBeGreaterThanOrEqual(price + atr * 0.5 - 0.01);
    expect(plan.l1Sell!.price).toBeLessThanOrEqual(price + atr * LEVEL_WINDOW_ATR + 0.01);
    expect(plan.invalidation!.price).toBeGreaterThanOrEqual(price * 0.85 - 0.01);
    expect(plan.invalidation!.price).toBeLessThan(plan.l1Buy!.low);
    expect(plan.l1Buy!.low - plan.invalidation!.price).toBeLessThanOrEqual(atr * 2);
  });
  it('prefers the nearest level and breaks near-ties toward the recently touched one', () => {
    const levels = [{ price: 16.36, source: 'swing low' as const, age: 14 }, { price: 22.44, source: 'swing low' as const, age: 5 }, { price: 26.59, source: 'recent low' as const }];
    expect(pickLevel(levels, 27.99, 4.2, 'support')!.price).toBe(26.59);
    expect(pickLevel(levels.slice(0, 2), 27.99, 4.2, 'support')!.price).toBe(22.44);
    const stale = [{ price: 26.9, source: 'support zone' as const, age: 200 }, { price: 26.5, source: 'swing low' as const, age: 2 }];
    expect(pickLevel(stale, 27.99, 4.2, 'support')!.price).toBe(26.5);
  });
  it('returns nothing outside the window, and the brief then prints not available', () => {
    const far = [{ price: 16.36, source: 'swing low' as const, age: 14 }];
    expect(pickLevel(far, 27.99, 2, 'support')).toBeNull();
    expect(pickLevel([{ price: 40, source: 'resistance zone' as const }], 27.99, 2, 'resistance')).toBeNull();
    const engine = bizTrendEngine(wdcxBars, defaultSettings)!;
    const plan = { ...buildTradePlan(engine, wdcxBars, null, '1D', defaultSettings.pivLen), support: null, l1Buy: null, l2Buy: null, invalidation: null };
    const text = formatStockBrief({ price: 27.99, changePct: 1, trend: 'DOWNTREND', distanceFromTrendLinePct: 0, recentSignals: [], zones: [], timeframes: null, vwap: null, checklist: null, plan });
    expect(text).toContain('Support not available');
    expect(text).toContain('L1 Buy not available / L2 Buy not available');
    expect(text).toContain('Invalidation not available');
  });
});
