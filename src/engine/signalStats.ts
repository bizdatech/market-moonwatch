import type { Bar } from "@/services/marketData";
import type { Signal } from "./bizTrendEngine";

export type SideStats = { total: number; wins: number; losses: number; open: number; winRate: number; avgMove: number };
export type SignalStats = { buy: SideStats; sell: SideStats; target: number; lookahead: number };

/**
 * Scores past BOTTOM BUY / TOP SELL signals. Entry is the close of the bar where the pivot is
 * confirmed (pivLen bars later, matching when it actually prints). A win hits the % target before
 * price breaks the pivot extreme; neither within `lookahead` bars counts as open.
 */
export function signalStats(bars: Bar[], signals: Signal[], pivLen: number, target = 0.03, lookahead = 30): SignalStats {
  const idx = new Map(bars.map((b, i) => [b.time, i]));
  const side = (prefix: string, long: boolean): SideStats => {
    let wins = 0, losses = 0, open = 0, moveSum = 0, closed = 0;
    for (const s of signals) {
      if (!s.text.startsWith(prefix)) continue;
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
  return { buy: side("BOTTOM BUY", true), sell: side("TOP SELL", false), target, lookahead };
}
