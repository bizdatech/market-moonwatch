import type { EngineOutput } from '@/engine/bizTrendEngine';
import { zoneRole } from '@/engine/bizTrendEngine';
import type { SignalSummary } from '@/engine/analysis';
import type { ScanResult } from '@/lib/scan';
import type { AnalysisSnapshot } from '@/lib/tradeoffAnalysis';

const frame = (s: SignalSummary): NonNullable<AnalysisSnapshot['timeframes']>['daily'] => ({ trend: s.trend, lastSignal: s.last?.label.slice(0, 40) ?? null, barsAgo: s.last?.barsAgo ?? null, smartMoneyIn: s.smartMoneyIn, bottomBuyRecent: s.bottomBuyRecent });
const round = (n: number, d = 4) => Number.isFinite(n) ? Number(n.toFixed(d)) : 0;

/** Compact "what the chart says right now" for the AI: latest signals, trend, nearest zones and the Daily/4H/1H checklist. */
export function buildAnalysisSnapshot(engine: EngineOutput | null, scan: ScanResult | null): AnalysisSnapshot | null {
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
  };
}
