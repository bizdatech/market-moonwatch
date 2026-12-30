import type { ApiKeys } from "@/lib/apiKeys";
import { recordTwelveRequest } from "@/lib/twelveQuota";
export type Timeframe = "15m" | "1h" | "2h" | "3h" | "4h" | "1D";
export type AssetMode = "stocks" | "crypto";
export type Bar = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type Feed = "Yahoo (free)" | "Alpaca Extended" | "Alpaca RTH" | "Binance 24/7" | "Twelve Data Backup" | "Twelve Data (ETF)" | "Demo";
export type MarketResult = {
  bars: Bar[];
  source: "demo" | "binance" | "twelve" | "alpaca" | "yahoo";
  loadedAt: number;
  feed?: Feed;
  notice?: string;
};
export const TIMEFRAMES: Timeframe[] = ["15m", "1h", "2h", "3h", "4h", "1D"];
export const HISTORY_BARS: Record<Timeframe, number> = { "15m": 2500, "1h": 2000, "2h": 2000, "3h": 1500, "4h": 1500, "1D": 800 };
export const MTF_CACHE_MS = 120_000;
const seconds: Record<Timeframe, number> = { "15m": 900, "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "1D": 86400 };
const intervals: Record<Timeframe, string> = { "15m": "15min", "1h": "1h", "2h": "2h", "3h": "1h", "4h": "4h", "1D": "1day" };
const bases: Record<string, number> = {
  AXTI: 9.48,
  SPCX: 31.7,
  INTC: 36.8,
  AMAT: 183.4,
  SOFI: 15.9,
  APP: 348.6,
  NVDA: 145.7,
  QQQ: 573.2,
  TSLA: 345,
  WDC: 70,
  AMA: 30,
  AXTL: 18,
  AXTU: 18,
  NVDX: 19,
  NVDL: 60,
  INTW: 30,
  APPX: 40,
  WDCX: 30,
  SPCH: 25,
  TSLL: 18,
  TQQQ: 80,
  BTCUSDT: 96500,
};
export function generateDemoBars(symbol: string, timeframe: Timeframe): Bar[] {
  let seed = [...(symbol + timeframe)].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const base = bases[symbol] ?? 80;
  const step = seconds[timeframe];
  const end = Math.floor(Date.now() / 1000 / step) * step;
  let last = base * 0.72;
  return Array.from({ length: 400 }, (_, i) => {
    const target = base * (0.72 + (i / 400) * 0.28 + Math.sin(i / 22) * 0.047 + Math.sin(i / 61) * 0.045);
    const open = last;
    const close = open + (target - open) * 0.22 + (random() - 0.46) * base * 0.012;
    const high = Math.max(open, close) + random() * base * 0.008;
    const low = Math.min(open, close) - random() * base * 0.008;
    last = close;
    return {
      time: end - (399 - i) * step,
      open,
      high,
      low,
      close,
      volume: Math.round((100000 + random() * 450000) * (i % 47 === 0 ? 4 : 1)),
    };
  });
}
/** Twelve Data sends "YYYY-MM-DD" or "YYYY-MM-DD HH:mm:ss" (UTC); full ISO strings pass through. */
export function parseProviderTime(value: string): number {
  const t = value.trim().replace(" ", "T");
  const iso = /Z$|[+-]\d\d:?\d\d$/.test(t) ? t : t.includes("T") ? `${t}Z` : `${t}T00:00:00Z`;
  return Date.parse(iso) / 1000;
}
export async function fetchMarketData(
  symbol: string,
  timeframe: Timeframe,
  apiKey: string,
  signal?: AbortSignal,
): Promise<MarketResult> {
  if (!symbol.endsWith("USDT") && !apiKey.trim())
    return { bars: generateDemoBars(symbol, timeframe), source: "demo", loadedAt: Date.now() };
  const crypto = symbol.endsWith("USDT");
  if (crypto) return { bars: await fetchBinance(symbol, timeframe, false, signal), source: "binance", loadedAt: Date.now() };
  const query = new URLSearchParams(
    crypto
      ? { symbol, interval: timeframe === "1D" ? "1d" : timeframe, limit: "400" }
      : { symbol, interval: intervals[timeframe], outputsize: String(HISTORY_BARS[timeframe] * (timeframe === "3h" ? 3 : 1)), timezone: "UTC", apikey: apiKey.trim() },
  );
  if (signal?.aborted) throw new Error("Request cancelled");
  recordTwelveRequest();
  const response = await fetch(
    `${crypto ? "https://data-api.binance.vision/api/v3/klines" : "https://api.twelvedata.com/time_series"}?${query}`,
    signal ? { signal } : {},
  );
  if (!response.ok) throw new ProviderError(`Market provider returned ${response.status}. Try Refresh again.`, response.status);
  const json = await response.json();
  let bars: Bar[];
  if (crypto) {
    if (!Array.isArray(json)) throw new Error(json.msg ?? "Crypto data is unavailable.");
    bars = json.map((row: (string | number)[]) => ({
      time: Number(row[0]) / 1000,
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }));
  } else {
    if (!Array.isArray(json.values)) throw new ProviderError(json.message ?? "No stock data returned. Check your API key.", Number(json.code) || 0);
    bars = json.values
      .map((row: Record<string, string>) => ({
        time: parseProviderTime(row["datetime"] ?? ""),
        open: Number(row["open"]),
        high: Number(row["high"]),
        low: Number(row["low"]),
        close: Number(row["close"]),
        volume: Number(row["volume"] ?? 0),
      }))
      .reverse();
  }
  bars = bars
    .filter((b) => Object.values(b).every(Number.isFinite))
    .sort((a, b) => a.time - b.time)
    .filter((bar, i, all) => i === 0 || bar.time !== all[i - 1]?.time);
  if (!bars.length) throw new Error("No valid candles returned by the market provider.");
  if (!crypto) bars = adjustSplits(bars);
  if (timeframe === "3h") bars = aggregateBars(bars, 10800);
  return { bars, source: crypto ? "binance" : "twelve", loadedAt: Date.now() };
}
const mtfCache = new Map<string, { at: number; value: Record<Timeframe, MarketResult> }>();
export async function fetchMTF(symbol: string, key: string): Promise<Record<Timeframe, MarketResult>> {
  const id = `${symbol}:${key}`;
  const cached = mtfCache.get(id);
  if (cached && Date.now() - cached.at < MTF_CACHE_MS) return cached.value;
  const results = await Promise.all(TIMEFRAMES.map((tf) => fetchMarketData(symbol, tf, key)));
  const value = Object.fromEntries(TIMEFRAMES.map((tf, i) => [tf, results[i]])) as Record<Timeframe, MarketResult>;
  mtfCache.set(id, { at: Date.now(), value });
  return value;
}
export type SymbolMatch = { symbol: string; name: string; exchange: string; type: string; country: string };
const PRIORITY = ["NASDAQ", "NYSE", "NYSE ARCA", "NYSEARCA", "CBOE", "BATS", "AMEX"];
export function rankMatches(list: SymbolMatch[]): SymbolMatch[] {
  const score = (m: SymbolMatch) => {
    const ex = PRIORITY.indexOf(m.exchange.toUpperCase());
    return (ex >= 0 ? 0 : m.country === "United States" ? 10 : 20) + (/etf/i.test(m.type) ? 0 : 1);
  };
  return [...list].sort((a, b) => score(a) - score(b));
}
export async function searchSymbols(query: string, apiKey: string, signal?: AbortSignal): Promise<SymbolMatch[]> {
  const q = query.trim();
  if (!q || !apiKey.trim()) return [];
  const params = new URLSearchParams({ symbol: q, outputsize: "12", apikey: apiKey.trim() });
  if (signal?.aborted) return [];
  recordTwelveRequest();
  const res = await fetch(`https://api.twelvedata.com/symbol_search?${params}`, signal ? { signal } : {});
  if (!res.ok) throw new Error(`Symbol search returned ${res.status}.`);
  const json = await res.json();
  if (!Array.isArray(json.data)) return [];
  return rankMatches(
    json.data
      .map((d: Record<string, string>) => ({
        symbol: d["symbol"] ?? "",
        name: d["instrument_name"] ?? "",
        exchange: d["exchange"] ?? "",
        type: d["instrument_type"] ?? "",
        country: d["country"] ?? "",
      }))
      .filter((m: SymbolMatch) => m.symbol),
  );
}
/** US regular session: 9:30–16:00 America/New_York, Mon–Fri (holidays not tracked). */
export function isUSMarketOpen(now: Date = new Date()): boolean {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  if (parts["weekday"] === "Sat" || parts["weekday"] === "Sun") return false;
  const mins = (Number(parts["hour"]) % 24) * 60 + Number(parts["minute"]);
  return mins >= 570 && mins < 960;
}
export function normalizeSymbol(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9.\-/:]/g, "");
}

export type Session = "pre" | "rth" | "post" | "closed";
/** US session by ET clock: pre 4:00–9:30, rth 9:30–16:00, post 16:00–20:00 weekdays; otherwise closed. */
export function usSession(now: Date = new Date()): Session {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  if (parts["weekday"] === "Sat" || parts["weekday"] === "Sun") return "closed";
  const m = (Number(parts["hour"]) % 24) * 60 + Number(parts["minute"]);
  return m >= 240 && m < 570 ? "pre" : m >= 570 && m < 960 ? "rth" : m >= 960 && m < 1200 ? "post" : "closed";
}
export class ProviderError extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}
export function isUnauthorizedError(err: unknown): boolean {
  return (err instanceof ProviderError && err.status === 401) || (err instanceof Error && /\b401\b/.test(err.message));
}
export function toBinancePair(symbol: string): string {
  const s = normalizeSymbol(symbol);
  return s.endsWith("USDT") ? s : `${s}USDT`;
}
const clean = (bars: Bar[]) => {
  const out = bars
    .filter((b) => [b.time, b.open, b.high, b.low, b.close, b.volume].every(Number.isFinite))
    .sort((a, b) => a.time - b.time)
    .filter((b, i, all) => i === 0 || b.time !== all[i - 1]?.time);
  if (!out.length) throw new ProviderError("No candles");
  return out;
};
async function getJson(url: string, init: RequestInit = {}) {
  const r = await fetch(url, init);
  if (!r.ok) throw new ProviderError(`Provider returned ${r.status}`, r.status);
  return r.json();
}
const alpacaTf: Record<Timeframe, string> = { "15m": "15Min", "1h": "1Hour", "2h": "2Hour", "3h": "3Hour", "4h": "4Hour", "1D": "1Day" };
export async function fetchAlpaca(symbol: string, tf: Timeframe, keys: ApiKeys, signal?: AbortSignal): Promise<Bar[]> {
  if (!keys.alpacaId || !keys.alpacaSecret) throw new ProviderError("No Alpaca key");
  const lookbackDays: Record<Timeframe, number> = { "15m": 365, "1h": 730, "2h": 1095, "3h": 1460, "4h": 1460, "1D": 1460 };
  const start = new Date(Date.now() - lookbackDays[tf] * 86_400_000).toISOString();
  const q = new URLSearchParams({ timeframe: alpacaTf[tf], limit: String(HISTORY_BARS[tf]), feed: "iex", sort: "desc", adjustment: "split", start });
  const rows: Bar[] = [];
  const pages = new Set<string>();
  do {
    const json = await getJson(`https://data.alpaca.markets/v2/stocks/${encodeURIComponent(symbol)}/bars?${q}`, {
      headers: { "APCA-API-KEY-ID": keys.alpacaId, "APCA-API-SECRET-KEY": keys.alpacaSecret }, ...(signal ? { signal } : {}),
    });
    if (!Array.isArray(json.bars)) throw new ProviderError("No Alpaca data");
    rows.push(...json.bars.map((b: Record<string, number | string>) => ({ time: Date.parse(String(b["t"])) / 1000, open: Number(b["o"]), high: Number(b["h"]), low: Number(b["l"]), close: Number(b["c"]), volume: Number(b["v"]) })));
    const token: unknown = json.next_page_token;
    if (typeof token !== "string" || !token || pages.has(token) || rows.length >= HISTORY_BARS[tf]) break;
    pages.add(token); q.set("page_token", token);
  } while (!signal?.aborted);
  const bars = adjustSplits(clean(rows)).slice(-HISTORY_BARS[tf]);
  return bars;
}
/** UTC-aligned aggregation: actual OHLCV only, never invent missing sessions. */
export function aggregateBars(bars: Bar[], intervalSeconds: number): Bar[] {
  const groups = new Map<number, Bar>();
  for (const b of bars) {
    const time = Math.floor(b.time / intervalSeconds) * intervalSeconds;
    const old = groups.get(time);
    if (old) { old.high = Math.max(old.high, b.high); old.low = Math.min(old.low, b.low); old.close = b.close; old.volume += b.volume; }
    else groups.set(time, { ...b, time });
  }
  return [...groups.values()].sort((a, b) => a.time - b.time);
}
export async function fetchBinance(pair: string, tf: Timeframe, futures = false, signal?: AbortSignal): Promise<Bar[]> {
  const target = HISTORY_BARS[tf] * (tf === "3h" ? 3 : 1);
  const q = new URLSearchParams({ symbol: pair, interval: tf === "1D" ? "1d" : tf === "3h" ? "1h" : tf, limit: String(Math.min(1000, target)) });
  const rows: Bar[] = [];
  let oldest = Infinity;
  while (rows.length < target) {
    q.set("limit", String(Math.min(1000, target - rows.length)));
    const json = await getJson(`${futures ? "https://fapi.binance.com/fapi/v1/klines" : "https://data-api.binance.vision/api/v3/klines"}?${q}`, signal ? { signal } : {});
    if (!Array.isArray(json)) throw new ProviderError("No Binance data");
    if (!json.length) break;
    const batch = json.map((r: (string | number)[]) => ({ time: Number(r[0]) / 1000, open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[5]) }));
    const first = batch[0];
    if (!first || first.time >= oldest) break;
    rows.push(...batch); oldest = first.time;
    if (batch.length < Number(q.get("limit"))) break;
    q.set("endTime", String(oldest * 1000 - 1));
  }
  const bars = clean(rows);
  return tf === "3h" ? aggregateBars(bars, 10800).slice(-HISTORY_BARS[tf]) : bars.slice(-HISTORY_BARS[tf]);
}
async function twelve(symbol: string, tf: Timeframe, keys: ApiKeys, signal?: AbortSignal) {
  if (!keys.twelve) throw new ProviderError("No Twelve Data key");
  return (await fetchMarketData(symbol, tf, keys.twelve, signal)).bars;
}
const hybridCache = new Map<string, { at: number; value: MarketResult }>();
export const HYBRID_CACHE_MS = 120_000;
export function clearHybridCache() {
  hybridCache.clear();
}
const etParts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
/** US Eastern clock for a unix time: calendar day key plus minutes since midnight. */
export function etClock(time: number): { day: string; minutes: number } {
  const p = Object.fromEntries(etParts.formatToParts(new Date(time * 1000)).map((x) => [x.type, x.value]));
  return { day: `${p["year"]}-${p["month"]}-${p["day"]}`, minutes: (Number(p["hour"]) % 24) * 60 + Number(p["minute"]) };
}
/** Aggregate intraday bars into N-hour candles anchored to the 4:00 AM ET pre-market open (4H = 04,08,12,16 ET). */
export function aggregateET(bars: Bar[], hours: number): Bar[] {
  const span = hours * 60;
  const groups = new Map<number, Bar>();
  for (const b of bars) {
    const { minutes } = etClock(b.time);
    const offset = Math.max(0, minutes - 240) % span;
    const start = b.time - offset * 60 - (b.time % 60);
    const old = groups.get(start);
    if (old) { old.high = Math.max(old.high, b.high); old.low = Math.min(old.low, b.low); old.close = b.close; old.volume += b.volume; }
    else groups.set(start, { ...b, time: start });
  }
  return [...groups.values()].sort((a, b) => a.time - b.time);
}
/**
 * Split adjustment for stock candles. Yahoo's chart feed (and sometimes other feeds) can leave bars before a
 * recent split unadjusted, which fakes the % change and skews the trend. Split events are used when the feed
 * provides them and the bars are still unadjusted; otherwise an overnight gap from one session close to the next
 * session open that lands within 12% of a clean split ratio (2, 3, 4, 5, 10, 20 ... or 1/2, 1/3 ...) is treated as a split.
 * Bars before the split are rescaled by that clean ratio, so % change, trend and signals use one consistent series.
 */
const SPLIT_FACTORS = [2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 40, 50, 100, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 7, 1 / 8, 1 / 10, 1 / 15, 1 / 20, 1 / 25, 1 / 30, 1 / 40, 1 / 50, 1 / 100];
const SPLIT_TOLERANCE = 0.12;
export type SplitEvent = { time: number; factor: number };
function cleanSplitRatio(ratio: number): number | null {
  if (!Number.isFinite(ratio) || ratio <= 0) return null;
  let best: number | null = null;
  let bestErr = SPLIT_TOLERANCE;
  for (const f of SPLIT_FACTORS) {
    const err = Math.abs(ratio / f - 1);
    if (err <= bestErr) { best = f; bestErr = err; }
  }
  return best;
}
export function adjustSplits(bars: Bar[], events: SplitEvent[] = []): Bar[] {
  if (bars.length < 2) return bars;
  const out = bars.map((b) => ({ ...b }));
  const rescaleBefore = (index: number, factor: number) => {
    for (let j = 0; j < index; j++) {
      const b = out[j]!;
      b.open *= factor; b.high *= factor; b.low *= factor; b.close *= factor;
      if (factor > 0) b.volume /= factor;
    }
  };
  for (let i = 1; i < out.length; i++) {
    const prev = out[i - 1]!, cur = out[i]!;
    if (etClock(prev.time).day === etClock(cur.time).day) continue;
    if (!(prev.close > 0) || !(cur.open > 0)) continue;
    const observed = cur.open / prev.close;
    const event = events.find((e) => e.time > prev.time && e.time <= cur.time + 86_400 && e.factor > 0);
    let factor: number | null = null;
    if (event) {
      // Event factor = new shares per old share (1/4 for a 1-for-4 reverse split). Prices scale by 1/factor.
      const priceFactor = 1 / event.factor;
      if (Math.abs(observed / priceFactor - 1) <= 0.35) factor = priceFactor;
    }
    if (factor === null && (observed >= 1.6 || observed <= 0.625)) factor = cleanSplitRatio(observed);
    if (factor !== null && Math.abs(factor - 1) > 1e-9) rescaleBefore(i, factor);
  }
  return out;
}
function yahooSplitEvents(events: unknown): SplitEvent[] {
  const splits = (events as { splits?: Record<string, { date?: number; numerator?: number; denominator?: number }> } | undefined)?.splits;
  if (!splits) return [];
  return Object.values(splits)
    .filter((e) => typeof e.date === "number" && !!e.numerator && !!e.denominator)
    .map((e) => ({ time: e.date!, factor: e.numerator! / e.denominator! }));
}
const yahooRaw = new Map<string, { at: number; bars: Promise<Bar[]> }>();
async function yahooBars(symbol: string, interval: "1d" | "60m" | "15m", range: "60d" | "730d" | "5y", signal?: AbortSignal): Promise<Bar[]> {
  const id = `${symbol}:${interval}`;
  const hit = yahooRaw.get(id);
  if (hit && Date.now() - hit.at < 20_000) return hit.bars;
  const run = (async () => {
    const q = new URLSearchParams({ symbol, interval, range });
    const json = await getJson(`/api/yahoo?${q}`, signal ? { signal } : {});
    const r = json?.chart?.result?.[0];
    const t: number[] | undefined = r?.timestamp;
    const quote = r?.indicators?.quote?.[0];
    if (!r || !t || !quote) throw new ProviderError(json?.chart?.error?.description ?? `No Yahoo data for ${symbol}`);
    const rows: Bar[] = t.map((time, i) => ({ time, open: quote.open[i], high: quote.high[i], low: quote.low[i], close: quote.close[i], volume: quote.volume[i] ?? 0 }));
    return adjustSplits(clean(rows.filter((b) => b.open != null && b.high != null && b.low != null && b.close != null)), yahooSplitEvents(r.events));
  })();
  yahooRaw.set(id, { at: Date.now(), bars: run });
  run.catch(() => yahooRaw.delete(id));
  return run;
}
/** Free, keyless US stock/ETF candles (Yahoo chart data via the same-origin /api/yahoo proxy). Includes pre/post-market for intraday. */
export async function fetchYahoo(symbol: string, tf: Timeframe, signal?: AbortSignal): Promise<Bar[]> {
  if (tf === "1D") return (await yahooBars(symbol, "1d", "5y", signal)).slice(-HISTORY_BARS[tf]);
  if (tf === "15m") return (await yahooBars(symbol, "15m", "60d", signal)).slice(-HISTORY_BARS[tf]);
  const hourly = await yahooBars(symbol, "60m", "730d", signal);
  if (tf === "1h") return hourly.slice(-HISTORY_BARS[tf]);
  return aggregateET(hourly, tf === "2h" ? 2 : tf === "3h" ? 3 : 4).slice(-HISTORY_BARS[tf]);
}
/** Crypto uses Binance; stocks and ETFs use Yahoo first, then configured backups. */
export async function fetchHybrid(
  symbol: string,
  tf: Timeframe,
  keys: ApiKeys,
  opts: { force?: boolean; signal?: AbortSignal; now?: Date; allowTwelve?: boolean; mode?: AssetMode } = {},
): Promise<MarketResult> {
  const useBinance = opts.mode === "crypto" || (!opts.mode && symbol.endsWith("USDT"));
  const id = `${useBinance ? "crypto" : "stocks"}_${symbol}_${tf}`;
  const hit = hybridCache.get(id);
  if (!opts.force && hit && Date.now() - hit.at < HYBRID_CACHE_MS && !(opts.allowTwelve === false && hit.value.source === "twelve")) return hit.value;
  const session = usSession(opts.now);
  const sig = opts.signal;
  type Step = [Feed, MarketResult["source"], string, () => Promise<Bar[]>];
  const alpaca: Step = [
    session === "rth" ? "Alpaca RTH" : "Alpaca Extended",
    "alpaca",
    "Alpaca",
    () => fetchAlpaca(symbol, tf, keys, sig),
  ];
  const td: Step = ["Twelve Data Backup", "twelve", "Twelve Data", () => twelve(symbol, tf, keys, sig)];
  // Stocks never query Binance: only explicit crypto mode or USDT pairs route to Binance.
  const yahoo: Step = ["Yahoo (free)", "yahoo", "Yahoo", () => fetchYahoo(symbol, tf, sig)];
  const hasAlpaca = Boolean(keys.alpacaId && keys.alpacaSecret);
  const hasTwelve = opts.allowTwelve !== false && Boolean(keys.twelve);
  const keyed: Step[] = isLeveragedETF(symbol)
    ? [...(hasTwelve ? [["Twelve Data (ETF)", "twelve", "Twelve Data", () => twelve(symbol, tf, keys, sig)] as Step] : []), ...(hasAlpaca ? [alpaca] : [])]
    : [...(hasAlpaca ? [alpaca] : []), ...(hasTwelve ? [td] : [])];
  const pair = toBinancePair(symbol);
  const chain: Step[] = useBinance
    ? [
        ["Binance 24/7", "binance", "Binance Spot", () => fetchBinance(pair, tf, false, sig)],
        ["Binance 24/7", "binance", "Binance Futures", () => fetchBinance(pair, tf, true, sig)],
      ]
    : [yahoo, ...keyed];
  let lastError: unknown = null;
  const authFailed: string[] = [];
  let shortAlpaca: MarketResult | undefined;
  for (let i = 0; i < chain.length; i++) {
    const step = chain[i];
    if (!step) continue;
    const [feed, source, label, run] = step;
    try {
      const notice = authFailed.length ? `${authFailed.join(" & ")} returned 401 — switched to ${feed}` : undefined;
      const value: MarketResult = { bars: await run(), source, feed, loadedAt: Date.now(), ...(notice ? { notice } : {}) };
      // A short Alpaca history may need the next backup, but never disguise TD bars as Alpaca.
      if (source === "alpaca" && value.bars.length < 120 && chain.slice(i + 1).some(step => step[1] === "twelve")) {
        shortAlpaca = value;
        continue;
      }
      hybridCache.set(id, { at: Date.now(), value });
      return value;
    } catch (e) {
      if (sig?.aborted) throw e;
      lastError = e;
      if (isUnauthorizedError(e)) {
        if (!authFailed.includes(label)) authFailed.push(label);
      }
    }
  }
  if (shortAlpaca) {
    hybridCache.set(id, { at: Date.now(), value: shortAlpaca });
    return shortAlpaca;
  }
  throw lastError instanceof Error ? lastError : new ProviderError("All market sources failed");
}
/** MTF load: sequential with 250ms stagger and cached results to reduce rate-limit pressure. */
export async function fetchHybridMTF(symbol: string, keys: ApiKeys, mode?: AssetMode): Promise<Record<Timeframe, MarketResult>> {
  const out = {} as Record<Timeframe, MarketResult>;
  const isCrypto = mode === "crypto" || (!mode && symbol.endsWith("USDT"));
  for (const [i, tf] of TIMEFRAMES.entries()) {
    const previous = TIMEFRAMES[i - 1];
    if (i) await new Promise((r) => setTimeout(r, !isCrypto && previous && out[previous]?.source === "twelve" ? 8100 : 250));
    out[tf] = await fetchHybrid(symbol, tf, keys, mode ? { mode } : {});
  }
  return out;
}
/** Live polling allowed: crypto 24/7, US stocks 4:00 AM–8:00 PM ET weekdays (or via Binance feed). */
export function liveAllowed(symbol: string, feed: Feed | undefined, now: Date = new Date(), mode?: AssetMode) {
  return mode === "crypto" || symbol.endsWith("USDT") || feed === "Binance 24/7" || usSession(now) !== "closed";
}
export const ETF_PAIRS: Record<string, string[]> = {
  AMAT: ["AMA"],
  AXTI: ["AXTL", "AXTU"],
  INTC: ["INTW"],
  NVDA: ["NVDX", "NVDL"],
  APP: ["APPX"],
  WDC: ["WDCX"],
  SPCX: ["SPCH"],
  SPOT: ["SPOG"],
  TSLA: ["TSLL"],
  QQQ: ["TQQQ"],
};

/** Paired leveraged ETFs prefer Twelve Data over IEX only when Yahoo fails. */
export function isLeveragedETF(symbol: string) {
  return Object.values(ETF_PAIRS).some((list) => list.includes(symbol));
}

/** Price Flow board feed: today's 5-minute price paths for the fixed US universe (keyless, via the same-origin /api/flow route). */
export type FlowRow = { s: string; prev: number; t: number[]; c: (number | null)[] };
export async function fetchFlowBoard(signal?: AbortSignal): Promise<{ at: number; rows: FlowRow[] }> {
  const json = await getJson("/api/flow", signal ? { signal } : {});
  if (!json || !Array.isArray(json.rows)) throw new ProviderError("No flow data");
  return json as { at: number; rows: FlowRow[] };
}
/** Last 24 hours of 5-minute closes for one Binance pair, for the BTC/ETH flow strip. */
export async function fetchCryptoFlow(pair: string, signal?: AbortSignal): Promise<{ times: number[]; closes: number[] }> {
  const json = await getJson(`https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=5m&limit=288`, signal ? { signal } : {});
  if (!Array.isArray(json) || !json.length) throw new ProviderError("No Binance data");
  return { times: json.map((r: (string | number)[]) => Number(r[0]) / 1000), closes: json.map((r: (string | number)[]) => Number(r[4])) };
}
