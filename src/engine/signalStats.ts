import type { Bar } from "@/services/marketData";
import type { Signal } from "./bizTrendEngine";

export type SideStats = { total: number; wins: number; losses: number; open: number; winRate: number; avgMove: number };
export type SignalStats = { buy: SideStats; buyDiv?: SideStats; sell: SideStats; target: number; lookahead: number };

/**
 * Scores past BOTTOM BUY / TOP SELL signals. Entry is the close of the bar where the pivot is
 * confirmed (pivLen bars later, matching when it actually prints). A win hits the % target before
 * price breaks the pivot extreme; neither within `lookahead` bars counts as open.
 */
export function signalStats(bars: Bar[], signals: Signal[], pivLen: number, target = 0.03, lookahead = 30): SignalStats {
  const idx = new Map(bars.map((b, i) => [b.time, i]));
  const side = (prefix: string, long: boolean, onlyDiv = false): SideStats => {
    let wins = 0, losses = 0, open = 0, moveSum = 0, closed = 0;
    for (const s of signals) {
      if (!s.text.startsWith(prefix) || (onlyDiv && !s.text.includes('★'))) continue;
      const p = idx.get(s.time);
      if (p === undefined) continue;
      const e = p + pivLen;
      if (e >= bars.length - 1) { open++; continue; }
      const entry = bars[e]!.close;
      const goal = long ? entry * (1 + target) : entry * (1 - target);
      let result = 0;
      for (let j = e + 1; j < Math.min(bars.length, e + 1 + lookahead); j++) {
        const b = bars[j]!;
        if (long ? b.low < s.price : b.high > s.price) { result = -1; moveSum += long ? s.price / entry - 1 : 1 - s.price / entry; break; }
        if (long ? b.high >= goal : b.low <= goal) { result = 1; moveSum += target; break; }
      }
      if (result === 1) wins++; else if (result === -1) losses++; else { open++; continue; }
      closed++;
    }
    const total = wins + losses + open;
    return { total, wins, losses, open, winRate: closed ? wins / closed : 0, avgMove: closed ? moveSum / closed : 0 };
  };
  return { buy: side("BOTTOM BUY", true), buyDiv: side("BOTTOM BUY", true, true), sell: side("TOP SELL", false), target, lookahead };
}

export type TuneCandidate = { pivLen: number; bandMult: number };
export type TuneResult = TuneCandidate & { winRate: number; closed: number };
export const TUNE_GRID: TuneCandidate[] = [3, 4, 5, 6].flatMap(pivLen => [1.25, 1.5, 1.75, 2].map(bandMult => ({ pivLen, bandMult })));
/** Picks the setting with the best combined win rate; needs at least `minSignals` scored signals to avoid overfitting. */
export function pickBest(candidates: TuneCandidate[], evaluate: (c: TuneCandidate) => SignalStats, minSignals = 5): TuneResult | null {
  let best: TuneResult | null = null;
  for (const c of candidates) {
    const s = evaluate(c);
    const wins = s.buy.wins + s.sell.wins, closed = wins + s.buy.losses + s.sell.losses;
    if (closed < minSignals) continue;
    const winRate = wins / closed;
    if (!best || winRate > best.winRate || (winRate === best.winRate && closed > best.closed)) best = { ...c, winRate, closed };
  }
  return best;
}

const CACHE = 'biz-trend-signal-stats-v1';
export const statsCacheKey = (view: string, pivLen: number, bandMult: number, now = new Date()) => `${view}:${pivLen}:${bandMult}:${now.toISOString().slice(0, 10)}`;
export function readStatsCache(key: string): SignalStats | null {
  try { const all = JSON.parse(localStorage.getItem(CACHE) ?? '{}') as Record<string, SignalStats>; return all[key] ?? null; } catch { return null; }
}
export function writeStatsCache(key: string, stats: SignalStats) {
  try { const all = JSON.parse(localStorage.getItem(CACHE) ?? '{}') as Record<string, SignalStats>; const today = key.slice(-10); const kept = Object.fromEntries(Object.entries(all).filter(([k]) => k.endsWith(today))); kept[key] = stats; localStorage.setItem(CACHE, JSON.stringify(kept)); } catch { /* storage unavailable */ }
}
