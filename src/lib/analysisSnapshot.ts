import type { EngineOutput } from '@/engine/bizTrendEngine';
import { atrArr, zoneRole } from '@/engine/bizTrendEngine';
import type { SignalSummary } from '@/engine/analysis';
import type { ScanResult } from '@/lib/scan';
import type { Bar } from '@/services/marketData';
import type { AnalysisSnapshot } from '@/lib/tradeoffAnalysis';
import { fmtPrice, LEVEL_WINDOW_ATR, pickLevel, type Level, type LevelCandidate, type PivotSignal, type TieredLevel, type TradePlan } from '@/lib/stockBrief';

const frame = (s: SignalSummary): NonNullable<AnalysisSnapshot['timeframes']>['daily'] => ({ trend: s.trend, lastSignal: s.last?.label.slice(0, 40) ?? null, barsAgo: s.last?.barsAgo ?? null, smartMoneyIn: s.smartMoneyIn, bottomBuyRecent: s.bottomBuyRecent });
const round = (n: number, d = 4) => Number.isFinite(n) ? Number(n.toFixed(d)) : 0;
const rp = (n: number) => round(n, Math.abs(n) >= 1 ? 2 : 4);

type Candidate = LevelCandidate;
const SWING_LEN = 3;
const SWING_LOOKBACK = 120;
/** Invalidation never sits further than this share of price below the current price. */
const INVALIDATION_MAX_PCT = 0.15;

/** Bars since price last traded through a level, so fresher levels can be preferred over months-old ones. */
function touchAge(bars: Bar[], low: number, high: number): number {
  for (let i = bars.length - 1; i >= 0; i--) { const b = bars[i]!; if (b.low <= high && b.high >= low) return bars.length - 1 - i; }
  return bars.length;
}
const isSwing = (bars: Bar[], i: number, hi: boolean) => {
  const v = hi ? bars[i]!.high : bars[i]!.low;
  for (let j = i - SWING_LEN; j <= i + SWING_LEN; j++) {
    if (j === i) continue;
    const w = hi ? bars[j]!.high : bars[j]!.low;
    if (hi ? w > v : w < v) return false;
  }
  return true;
};

/** Real chart levels: zones, VWAP, bands, trend line, Fibonacci, recent swing lows/highs and the latest bar's low/high. */
function candidates(engine: EngineOutput, bars: Bar[], vwap: number | null, atr: number | null): Candidate[] {
  const price = engine.price;
  const unit = atr ?? price * 0.02;
  const tol = unit * 0.05;
  const out: Candidate[] = [];
  for (const z of engine.zones.filter(z => !z.retired)) {
    const role = zoneRole(price, z);
    const mid = (z.top + z.bottom) / 2;
    out.push({ price: mid, source: role === 'support' ? 'support zone' : role === 'resistance' ? 'resistance zone' : 'chart zone', low: z.bottom, high: z.top, age: touchAge(bars, z.bottom, z.top) });
  }
  if (vwap !== null && Number.isFinite(vwap)) out.push({ price: vwap, source: 'VWAP' });
  if (engine.midLast) out.push({ price: engine.midLast, source: 'trend line' });
  const lower = engine.lower.at(-1)?.value; const upper = engine.upper.at(-1)?.value;
  if (lower) out.push({ price: lower, source: 'lower band' });
  if (upper) out.push({ price: upper, source: 'upper band' });
  for (const f of engine.fib) out.push({ price: f.price, source: 'Fibonacci' });
  const n = bars.length;
  for (let i = Math.max(SWING_LEN, n - SWING_LOOKBACK); i < n - SWING_LEN; i++) {
    const b = bars[i]!;
    if (isSwing(bars, i, false)) out.push({ price: b.low, source: 'swing low', age: touchAge(bars, b.low - tol, b.low + tol) });
    if (isSwing(bars, i, true)) out.push({ price: b.high, source: 'swing high', age: touchAge(bars, b.high - tol, b.high + tol) });
  }
  // The latest bar's own low/high counts once price has moved clearly away from it.
  const last = bars.at(-1);
  if (last) {
    if (price - last.low >= unit * 0.25) out.push({ price: last.low, source: 'recent low' });
    if (last.high - price >= unit * 0.25) out.push({ price: last.high, source: 'recent high' });
  }
  return out.filter(c => Number.isFinite(c.price) && c.price > 0);
}

function latestPivot(engine: EngineOutput, bars: Bar[], pivLen: number): PivotSignal | null {
  const index = new Map(bars.map((b, i) => [b.time, i]));
  const n = bars.length;
  let best: PivotSignal | null = null; let bestIdx = -1;
  for (const s of engine.signals) {
    const isBuy = s.text.startsWith('BOTTOM BUY'); const isSell = s.text.startsWith('TOP SELL');
    if (!isBuy && !isSell) continue;
    const i = index.get(s.time);
    if (i === undefined || i < bestIdx) continue;
    bestIdx = i;
    const barsAgo = n - 1 - i;
    best = { label: isBuy ? 'Bottom Buy' : 'Top Sell', price: rp(s.price), barsAgo, confirmed: barsAgo >= pivLen, divergence: s.text.includes('DIV') };
  }
  return best;
}

function latestSmartMoney(engine: EngineOutput, bars: Bar[]): TradePlan['smartMoney'] {
  const index = new Map(bars.map((b, i) => [b.time, i]));
  let best: TradePlan['smartMoney'] = null; let bestIdx = -1;
  for (const s of engine.signals) {
    if (!s.text.startsWith('SMART MONEY')) continue;
    const i = index.get(s.time);
    if (i === undefined || i < bestIdx) continue;
    bestIdx = i;
    best = { label: s.text.startsWith('SMART MONEY IN') ? 'Smart Money In' : 'Smart Money Out', barsAgo: bars.length - 1 - i };
  }
  return best && best.barsAgo <= 10 ? best : null;
}

export function buildTradePlan(engine: EngineOutput, bars: Bar[], scan: ScanResult | null, timeframe: string, pivLen: number): TradePlan {
  const price = engine.price;
  const atrRaw = bars.length > 15 ? atrArr(bars, 14).at(-1) ?? null : null;
  const atr = atrRaw && Number.isFinite(atrRaw) && atrRaw > 0 ? atrRaw : null;
  const vwapValue = scan && scan.vwap.state !== 'n/a' ? scan.vwap.vwap : null;
  const all = candidates(engine, bars, vwapValue, atr);
  // Nearest real level inside the LEVEL_WINDOW_ATR window, preferring recently touched ones; none in the window means "not available".
  // Swing and recent lows only act as support, swing and recent highs only as resistance.
  const sup = pickLevel(all.filter(c => c.source !== 'swing high' && c.source !== 'recent high'), price, atr, 'support');
  const res = pickLevel(all.filter(c => c.source !== 'swing low' && c.source !== 'recent low'), price, atr, 'resistance');
  const support: Level | null = sup ? { price: rp(sup.high ?? sup.price), source: sup.source } : null;
  const resistance: Level | null = res ? { price: rp(res.low ?? res.price), source: res.source } : null;

  const pivot = latestPivot(engine, bars, pivLen);
  const smartMoney = latestSmartMoney(engine, bars);

  // L1 Buy: aggressive entry zone at the nearest support (zone edges when it is a zone).
  let l1Buy: TieredLevel | null = null;
  if (sup) {
    const low = sup.low ?? sup.price - (atr ?? sup.price * 0.005) * 0.15;
    const high = sup.high ?? sup.price + (atr ?? sup.price * 0.005) * 0.15;
    // A buy zone should not extend above the current price.
    l1Buy = { low: rp(Math.min(low, price)), high: rp(Math.min(high, price)), source: sup.source };
  }
  // L2 Buy: confirmation entry above the L1 zone, and NEVER above the current price.
  // Prefer the nearest level above L1 that is at or below price; otherwise half an ATR above L1 if that is still <= price.
  // If price is sitting inside the L1 zone (no room above L1 and at or below price), L2 is not available.
  let l2Buy: TradePlan['l2Buy'] = null;
  if (l1Buy) {
    const top = l1Buy.high;
    const unit = atr ?? top * 0.02;
    const candidatesL2 = all
      .filter(c => c.source !== 'recent low' && c.source !== 'recent high')
      .map(c => c.low ?? c.price)
      .filter(v => v > top * 1.001 && v <= price * 1.0005)
      .sort((x, y) => x - y);
    if (candidatesL2.length) {
      const v = candidatesL2[0]!;
      const src = all.find(c => (c.low ?? c.price) === v)?.source ?? 'chart zone';
      l2Buy = { price: rp(Math.min(v, price)), source: src };
    } else if (top + unit * 0.5 <= price * 1.0005 && top < price) {
      l2Buy = { price: rp(Math.min(top + unit * 0.5, price)), source: 'measured move', estimated: true };
    } else if (price > top * 1.001) {
      l2Buy = { price: rp(price), source: 'measured move', estimated: true };
    }
    if (l2Buy && l2Buy.price > rp(price)) l2Buy = { ...l2Buy, price: rp(price) };
  }
  // Sell targets come from real levels above price: resistance zones, upper band, Fibonacci, trend line, VWAP, swing highs.
  const sellReach = price + (atr ?? price * 0.02) * LEVEL_WINDOW_ATR;
  const sellPool: Candidate[] = all.filter(c => c.source !== 'recent low' && c.source !== 'swing low' && (c.low ?? c.price) > price * 1.001);
  for (const f of engine.fib) if (f.price > price * 1.001) sellPool.push({ price: f.price, source: 'Fibonacci' });
  const swing = bars.slice(-60);
  if (swing.length) { const hi = Math.max(...swing.map(b => b.high)); if (hi > price * 1.001) sellPool.push({ price: hi, source: 'swing high' }); }
  const floorForSell = Math.max(price + (atr ?? price * 0.01) * 0.5, price, l2Buy?.price ?? 0);
  const sellCandidates = sellPool.filter(c => (c.low ?? c.price) > floorForSell * 1.001 && (c.low ?? c.price) <= sellReach).sort((a, b) => a.price - b.price)
    .filter((c, i, arr) => i === 0 || c.price > arr[i - 1]!.price * 1.003);
  const sellPrice = (c: Candidate) => rp(c.source.endsWith('zone') ? c.low ?? c.price : c.price);
  const first = sellCandidates[0] ?? null;
  const l1Sell: Level | null = first ? { price: sellPrice(first), source: first.source } : null;
  // L2 Sell: extended target, the next level above L1 Sell, else a measured move of the L1 Buy to L1 Sell range.
  let l2Sell: Level | null = null;
  if (l1Sell) {
    const nextUp = sellCandidates.find(c => sellPrice(c) > l1Sell.price * 1.003);
    if (nextUp) l2Sell = { price: sellPrice(nextUp), source: nextUp.source };
    else if (l1Buy) l2Sell = { price: rp(l1Sell.price + (l1Sell.price - l1Buy.high)), source: 'measured move' };
  }

  // Invalidation: below the L1 Buy zone, and below a recent Bottom Buy low when that is lower.
  let invalidation: TradePlan['invalidation'] = null;
  if (l1Buy) {
    const buffer = (atr ?? l1Buy.low * 0.01) * 0.25;
    let level = l1Buy.low - buffer; let basis = `below the L1 Buy ${l1Buy.source}`;
    if (pivot?.label === 'Bottom Buy' && pivot.price < l1Buy.low && pivot.price > l1Buy.low - (atr ?? l1Buy.low * 0.05) * 2) { level = pivot.price - buffer; basis = 'below the Bottom Buy low'; }
    const maxRisk = atr ?? l1Buy.low * 0.03;
    if (l1Buy.low - level > maxRisk) { level = l1Buy.low - maxRisk; basis = `below the L1 Buy ${l1Buy.source}, capped at 1 ATR`; }
    // Never further than 15 percent below price; if that cannot sit below the buy zone, there is no usable invalidation.
    const floor = price * (1 - INVALIDATION_MAX_PCT);
    if (level < floor) { level = floor; basis = `below the L1 Buy ${l1Buy.source}, capped at 15 percent below price`; }
    if (level < l1Buy.low) invalidation = { price: rp(level), basis };
  } else if (pivot?.label === 'Bottom Buy') {
    const level = pivot.price - (atr ?? pivot.price * 0.01) * 0.25;
    if (level >= price * (1 - INVALIDATION_MAX_PCT)) invalidation = { price: rp(level), basis: 'below the Bottom Buy low' };
  }

  // Latest Biz x Trend Bottom Buy / Top Sell across Daily, 4H and 15m (computed in-app from candles by scanSymbol).
  const hits = scan?.pivots ?? [];
  const tfLatest = hits.length ? [...hits].sort((a, b) => b.time - a.time)[0]! : null;
  let latestSignal: TradePlan['latestSignal'] = null;
  if (tfLatest) {
    latestSignal = { label: tfLatest.label, price: rp(tfLatest.price), timeframe: tfLatest.timeframe, time: tfLatest.time, barsAgo: tfLatest.barsAgo, confirmed: tfLatest.confirmed, flag: null };
  } else if (!scan) {
    const idx = new Map(bars.map((b, i) => [b.time, i]));
    let bi = -1;
    for (const sig of engine.signals) {
      if (!/^(BOTTOM BUY|TOP SELL)/.test(sig.text)) continue;
      const i = idx.get(sig.time);
      if (i === undefined || i < bi) continue;
      bi = i;
      const barsAgo = bars.length - 1 - i;
      latestSignal = { label: sig.text.startsWith('BOTTOM BUY') ? 'Bottom Buy' : 'Top Sell', price: rp(sig.price), timeframe, time: sig.time, barsAgo, confirmed: barsAgo >= pivLen, flag: null };
    }
  }
  // Cross-check the signal against the tiered levels. "Near" = within half an ATR, or 1 percent of price when ATR is missing.
  if (latestSignal) {
    const tol = atr ? atr * 0.5 : price * 0.01;
    const sp = latestSignal.price;
    if (latestSignal.label === 'Bottom Buy') {
      const inL1 = l1Buy !== null && sp >= l1Buy.low - tol && sp <= l1Buy.high + tol;
      const nearL2 = l2Buy !== null && Math.abs(sp - l2Buy.price) <= tol;
      if (inL1 || nearL2) latestSignal.flag = 'signal confirmed';
    } else if (l1Sell && Math.abs(sp - l1Sell.price) <= tol) latestSignal.flag = 'take profit watch';
  }

  // Verdict.
  const daily = scan?.daily.trend ?? null; const h4 = scan?.h4.trend ?? null;
  const vwapState = scan?.vwap.state ?? 'n/a';
  let verdict: TradePlan['verdict'] = 'Wait'; let verdictReason = '';
  const freshTopSell = pivot?.label === 'Top Sell' && pivot.barsAgo <= 10;
  const freshBottomBuy = pivot?.label === 'Bottom Buy' && pivot.barsAgo <= 10;
  if (invalidation && price < invalidation.price) { verdict = 'Avoid'; verdictReason = `Price is below the invalidation level ${fmtPrice(invalidation.price)}.`; }
  else if (daily === 'DOWNTREND' && h4 === 'DOWNTREND') { verdict = 'Avoid'; verdictReason = 'Daily and 4H are both in a downtrend.'; }
  else if (freshTopSell && engine.trend === 'DOWNTREND') { verdict = 'Avoid'; verdictReason = `A Top Sell printed ${barsAgoText(pivot!.barsAgo)} and the chart trend is down.`; }
  else if (l1Buy && price > l1Buy.high + (atr ?? price * 0.02) * 1.5 && !(l2Buy && price <= l2Buy.price * 1.005)) { verdict = 'Wait'; verdictReason = `Price is stretched above the L1 Buy zone, so wait for a pullback toward ${fmtPrice(l2Buy ? l2Buy.price : l1Buy.high)}.`; }
  else if ((daily === 'UPTREND' || h4 === 'UPTREND') && engine.trend === 'UPTREND' && vwapState !== 'below' && (freshBottomBuy || smartMoney?.label === 'Smart Money In' || (l1Buy !== null && price <= l1Buy.high + (atr ?? price * 0.01)))) {
    verdict = 'Enter'; verdictReason = `Trend is up${vwapState === 'n/a' ? '' : ' and price holds VWAP'}, with price near the L1 Buy zone${freshBottomBuy ? ' after a Bottom Buy' : ''}.`;
  } else {
    const reasons: string[] = [];
    if (daily && h4 && daily !== h4) reasons.push('Daily and 4H disagree');
    if (vwapState === 'below') reasons.push('price is below VWAP');
    if (engine.trend === 'DOWNTREND') reasons.push(`the ${timeframe} trend is down`);
    if (!freshBottomBuy && smartMoney?.label !== 'Smart Money In') reasons.push('no fresh Bottom Buy or Smart Money In');
    if (!scan) reasons.push('Daily, 4H and VWAP data were not loaded');
    verdict = 'Wait'; verdictReason = `${reasons.length ? reasons.join(', ').replace(/^./, c => c.toUpperCase()) : 'The setup is not confirmed yet'}. Wait for L1 to hold or a close above ${l2Buy ? fmtPrice(l2Buy.price) : 'the L2 Buy level'}.`;
  }

  return {
    timeframe, chartTrend: engine.trend, atr: atr === null ? null : round(atr), support, resistance, pivot, smartMoney,
    l1Buy, l2Buy, l1Sell, l2Sell, invalidation, verdict, verdictReason: verdictReason.slice(0, 300), latestSignal,
  };
}
const barsAgoText = (n: number) => (n === 0 ? 'on the latest bar' : `${n} bar${n === 1 ? '' : 's'} ago`);

/** Compact "what the chart says right now" for the AI: latest signals, trend, nearest zones, the Daily/4H/1H checklist and the computed trade plan. */
export function buildAnalysisSnapshot(engine: EngineOutput | null, scan: ScanResult | null, bars: Bar[] = [], timeframe = '', pivLen = 5): AnalysisSnapshot | null {
  if (!engine) return null;
  const price = engine.price;
  const recentSignals = engine.signals
    .filter(s => /^(BOTTOM BUY|TOP SELL|SMART MONEY|BUY|SELL)/.test(s.text))
    .sort((a, b) => a.time - b.time).slice(-8)
    .map(s => ({ at: new Date(s.time * 1000).toISOString().slice(0, 16), label: s.text.replace(/ [\d.]+$/, '').slice(0, 40), price: round(s.price) }));
  const zones = engine.zones.filter(z => !z.retired)
    .sort((a, b) => Math.abs((a.top + a.bottom) / 2 - price) - Math.abs((b.top + b.bottom) / 2 - price)).slice(0, 4)
    .map(z => ({ role: zoneRole(price, z), bottom: round(z.bottom), top: round(z.top), touches: Math.min(1000, Math.max(0, Math.round(z.touches))) }));
  return {
    price: round(price), changePct: round(engine.change, 2), trend: engine.trend,
    distanceFromTrendLinePct: engine.midLast ? round((price - engine.midLast) / engine.midLast * 100, 2) : null,
    recentSignals, zones,
    timeframes: scan ? { daily: frame(scan.daily), h4: frame(scan.h4), h1: frame(scan.h1) } : null,
    vwap: scan ? { state: scan.vwap.state, value: scan.vwap.vwap === null ? null : round(scan.vwap.vwap) } : null,
    checklist: scan ? { score: scan.conf.score, dailyH4: scan.conf.dailyH4, h1SmartMoneyOrBottomBuy: scan.conf.h1 } : null,
    plan: bars.length ? buildTradePlan(engine, bars, scan, timeframe, pivLen) : null,
  };
}
