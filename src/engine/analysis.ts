import type { Bar } from "@/services/marketData";
import { etClock } from "@/services/marketData";
import type { EngineOutput } from "@/engine/bizTrendEngine";

/** Session VWAP (resets each US Eastern calendar day, pre/post-market included). */
export function vwapSeries(bars: Bar[]): { time: number; value: number; newSession: boolean }[] {
  const out: { time: number; value: number; newSession: boolean }[] = [];
  let day = "";
  let pv = 0;
  let vol = 0;
  for (const b of bars) {
    const d = etClock(b.time).day;
    const newSession = d !== day;
    if (newSession) { day = d; pv = 0; vol = 0; }
    const typical = (b.high + b.low + b.close) / 3;
    pv += typical * b.volume;
    vol += b.volume;
    if (vol > 0) out.push({ time: b.time, value: pv / vol, newSession });
  }
  return out;
}

export type VwapState = "reclaimed" | "above" | "below" | "n/a";
/** Where price sits against today's VWAP. "reclaimed" = above now after closing below earlier in the same session. */
export function vwapState(bars: Bar[]): { state: VwapState; vwap: number | null } {
  if (!bars.length) return { state: "n/a", vwap: null };
  const series = vwapSeries(bars);
  const last = bars.at(-1)!;
  const day = etClock(last.time).day;
  const byTime = new Map(series.map((p) => [p.time, p.value]));
  const today = bars.filter((b) => etClock(b.time).day === day && byTime.has(b.time));
  const now = byTime.get(last.time);
  if (!today.length || now === undefined) return { state: "n/a", vwap: null };
  if (last.close < now) return { state: "below", vwap: now };
  const wasBelow = today.slice(0, -1).some((b) => b.close < (byTime.get(b.time) ?? -Infinity));
  return { state: wasBelow ? "reclaimed" : "above", vwap: now };
}

export type SignalSummary = {
  trend: "UPTREND" | "DOWNTREND" | null;
  last: { label: string; kind: "up" | "down"; barsAgo: number } | null;
  smartMoneyIn: boolean;
  bottomBuyRecent: boolean;
  price: number | null;
  change: number | null;
};
const DIRECTIONAL = ["BUY ▲", "SELL ▼", "BOTTOM BUY", "TOP SELL"];
/** Latest directional signal on the chart (BUY/SELL arrows, Bottom Buy, Top Sell) plus recent Smart Money In / Bottom Buy flags. */
export function summarizeSignals(engine: EngineOutput | null, bars: Bar[], recent = 10): SignalSummary {
  if (!engine || !bars.length) return { trend: null, last: null, smartMoneyIn: false, bottomBuyRecent: false, price: null, change: null };
  const index = new Map(bars.map((b, i) => [b.time, i]));
  const n = bars.length;
  let last: SignalSummary["last"] = null;
  let lastIdx = -1;
  let smartMoneyIn = false;
  let bottomBuyRecent = false;
  for (const s of engine.signals) {
    const i = index.get(s.time);
    if (i === undefined) continue;
    if (s.text.startsWith("SMART MONEY IN") && n - 1 - i < recent) smartMoneyIn = true;
    if (s.text.startsWith("BOTTOM BUY") && n - 1 - i < recent) bottomBuyRecent = true;
    if (DIRECTIONAL.some((d) => s.text.startsWith(d)) && i >= lastIdx) {
      lastIdx = i;
      last = { label: s.text.replace(/ [\d.]+$/, ""), kind: s.kind === "up" ? "up" : "down", barsAgo: n - 1 - i };
    }
  }
  return { trend: engine.trend, last, smartMoneyIn, bottomBuyRecent, price: engine.price, change: engine.change };
}

export type Confirmation = {
  score: number;
  total: 3;
  dailyH4: "up" | "down" | "split" | "n/a";
  h1: boolean | null;
  vwap: VwapState;
  confirmed: boolean;
};
/** Multi-timeframe checklist: Daily+4H agree bullish, 1h Smart Money In or Bottom Buy recently, price above/reclaimed VWAP. */
export function confirmation(daily: SignalSummary, h4: SignalSummary, h1: SignalSummary | null, vwap: VwapState): Confirmation {
  const dailyH4 = !daily.trend || !h4.trend ? "n/a" : daily.trend === h4.trend ? (daily.trend === "UPTREND" ? "up" : "down") : "split";
  const h1ok = h1 ? h1.smartMoneyIn || h1.bottomBuyRecent : null;
  const vwapOk = vwap === "reclaimed" || vwap === "above";
  const score = (dailyH4 === "up" ? 1 : 0) + (h1ok ? 1 : 0) + (vwapOk ? 1 : 0);
  return { score, total: 3, dailyH4, h1: h1ok, vwap, confirmed: score === 3 };
}
