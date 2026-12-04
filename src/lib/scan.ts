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
  loadedAt: number;
};

/** Load Daily, 4H, 1h and 15m candles for one ticker and reduce them to the at-a-glance signal row. */
export async function scanSymbol(symbol: string, keys: ApiKeys, settings: Settings, opts: { force?: boolean; signal?: AbortSignal; mode?: AssetMode } = {}): Promise<ScanResult> {
  const get = (tf: "1D" | "4h" | "1h" | "15m") => fetchHybrid(symbol, tf, keys, { ...(opts.force ? { force: true } : {}), ...(opts.signal ? { signal: opts.signal } : {}), ...(opts.mode ? { mode: opts.mode } : {}) });
  const [d, h4, h1, m15] = await Promise.all([get("1D"), get("4h"), get("1h"), get("15m").catch(() => null)]);
  const daily = summarizeSignals(bizTrendEngine(d.bars, settings), d.bars);
  const fourH = summarizeSignals(bizTrendEngine(h4.bars, settings), h4.bars);
  const oneH = summarizeSignals(bizTrendEngine(h1.bars, settings), h1.bars);
  const vwap = vwapState((m15 ?? h1).bars);
  return {
    symbol,
    price: daily.price,
    change: daily.change,
    daily,
    h4: fourH,
    h1: oneH,
    vwap,
    conf: confirmation(daily, fourH, oneH, vwap.state),
    loadedAt: Date.now(),
  };
}
