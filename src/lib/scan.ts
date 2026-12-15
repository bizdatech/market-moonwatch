import type { ApiKeys } from "@/lib/apiKeys";
import { bizTrendEngine, type Settings } from "@/engine/bizTrendEngine";
import { confirmation, summarizeSignals, vwapState, type Confirmation, type SignalSummary, type VwapState } from "@/engine/analysis";
import { fetchHybrid, type AssetMode } from "@/services/marketData";

export type ScanResult = {
  symbol: string;
  price: number | null;
  change: number | null;
  daily: SignalSummary;
  h4: SignalSummary;
  h1: SignalSummary;
  vwap: { state: VwapState; vwap: number | null };
  conf: Confirmation;
  /** Latest Bottom Buy / Top Sell on Daily, 4H and 15m, with the pivot bar time, for the AI reply. */
  pivots?: PivotHit[];
  loadedAt: number;
};

export type PivotHit = {
  timeframe: "Daily" | "4H" | "15m";
  label: "Bottom Buy" | "Top Sell";
  price: number;
  time: number;
  barsAgo: number;
  confirmed: boolean;
  divergence: boolean;
};

/** Latest Bottom Buy / Top Sell drawn by the engine on one timeframe. Pivot labels sit on the pivot bar and confirm pivLen bars later. */
export function latestPivotHit(engine: ReturnType<typeof bizTrendEngine>, bars: { time: number }[], timeframe: PivotHit["timeframe"], pivLen: number): PivotHit | null {
  if (!engine || !bars.length) return null;
  const index = new Map(bars.map((b, i) => [b.time, i]));
  let best: PivotHit | null = null;
  let bestIdx = -1;
  for (const sig of engine.signals) {
    const buy = sig.text.startsWith("BOTTOM BUY");
    const sell = sig.text.startsWith("TOP SELL");
    if (!buy && !sell) continue;
    const i = index.get(sig.time);
    if (i === undefined || i < bestIdx) continue;
    bestIdx = i;
    const barsAgo = bars.length - 1 - i;
    best = { timeframe, label: buy ? "Bottom Buy" : "Top Sell", price: sig.price, time: sig.time, barsAgo, confirmed: barsAgo >= pivLen, divergence: sig.text.includes("DIV") };
  }
  return best;
}

/** Load Daily, 4H, 1h and 15m candles for one ticker and reduce them to the at-a-glance signal row. */
export async function scanSymbol(symbol: string, keys: ApiKeys, settings: Settings, opts: { force?: boolean; signal?: AbortSignal; mode?: AssetMode } = {}): Promise<ScanResult> {
  const get = (tf: "1D" | "4h" | "1h" | "15m") => fetchHybrid(symbol, tf, keys, { ...(opts.force ? { force: true } : {}), ...(opts.signal ? { signal: opts.signal } : {}), ...(opts.mode ? { mode: opts.mode } : {}) });
  const [d, h4, h1, m15] = await Promise.all([get("1D"), get("4h"), get("1h"), get("15m").catch(() => null)]);
  const daily = summarizeSignals(bizTrendEngine(d.bars, settings), d.bars);
  const fourH = summarizeSignals(bizTrendEngine(h4.bars, settings), h4.bars);
  const oneH = summarizeSignals(bizTrendEngine(h1.bars, settings), h1.bars);
  const vwap = vwapState((m15 ?? h1).bars);
  const pivLen = settings.pivLen;
  const pivots = [
    latestPivotHit(bizTrendEngine(d.bars, settings), d.bars, "Daily", pivLen),
    latestPivotHit(bizTrendEngine(h4.bars, settings), h4.bars, "4H", pivLen),
    m15 ? latestPivotHit(bizTrendEngine(m15.bars, settings), m15.bars, "15m", pivLen) : null,
  ].filter((p): p is PivotHit => p !== null);
  return {
    symbol,
    price: daily.price,
    change: daily.change,
    daily,
    h4: fourH,
    h1: oneH,
    vwap,
    conf: confirmation(daily, fourH, oneH, vwap.state),
    pivots,
    loadedAt: Date.now(),
  };
}
