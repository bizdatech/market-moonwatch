export type Timeframe = '15m' | '1h' | '4h' | '1D';
export type Bar = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type MarketResult = { bars: Bar[]; source: 'demo' | 'binance' | 'twelve'; loadedAt: number };
export const TIMEFRAMES: Timeframe[] = ['15m', '1h', '4h', '1D'];
export const MTF_CACHE_MS = 120_000;
const seconds: Record<Timeframe, number> = { '15m': 900, '1h': 3600, '4h': 14400, '1D': 86400 };
const intervals: Record<Timeframe, string> = { '15m': '15min', '1h': '1h', '4h': '4h', '1D': '1day' };
const bases: Record<string, number> = { AXTI: 9.48, SPCX: 31.7, INTC: 36.8, AMAT: 183.4, SOFI: 15.9, APP: 348.6, NVDA: 145.7, QQQ: 573.2, BTCUSDT: 96500 };
export function generateDemoBars(symbol: string, timeframe: Timeframe): Bar[] {
  let seed = [...symbol + timeframe].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const base = bases[symbol] ?? 80;
  const step = seconds[timeframe];
  const end = Math.floor(Date.now() / 1000 / step) * step;
  let last = base * .72;
  return Array.from({ length: 400 }, (_, i) => {
    const target = base * (.72 + i / 400 * .28 + Math.sin(i / 22) * .047 + Math.sin(i / 61) * .045);
    const open = last;
    const close = open + (target - open) * .22 + (random() - .46) * base * .012;
    const high = Math.max(open, close) + random() * base * .008;
    const low = Math.min(open, close) - random() * base * .008;
    last = close;
    return { time: end - (399 - i) * step, open, high, low, close, volume: Math.round((100000 + random() * 450000) * (i % 47 === 0 ? 4 : 1)) };
  });
}
export async function fetchMarketData(symbol: string, timeframe: Timeframe, apiKey: string, signal?: AbortSignal): Promise<MarketResult> {
  if (!symbol.endsWith('USDT') && !apiKey.trim()) return { bars: generateDemoBars(symbol, timeframe), source: 'demo', loadedAt: Date.now() };
  const crypto = symbol.endsWith('USDT');
  const query = new URLSearchParams(crypto ? { symbol, interval: timeframe === '1D' ? '1d' : timeframe, limit: '400' } : { symbol, interval: intervals[timeframe], outputsize: '400', apikey: apiKey.trim() });
  const response = await fetch(`${crypto ? 'https://api.binance.com/api/v3/klines' : 'https://api.twelvedata.com/time_series'}?${query}`, signal ? { signal } : {});
  if (!response.ok) throw new Error(`Market provider returned ${response.status}. Try Refresh again.`);
  const json = await response.json();
  let bars: Bar[];
  if (crypto) {
    if (!Array.isArray(json)) throw new Error(json.msg ?? 'Crypto data is unavailable.');
    bars = json.map((row: (string | number)[]) => ({ time: Number(row[0]) / 1000, open: Number(row[1]), high: Number(row[2]), low: Number(row[3]), close: Number(row[4]), volume: Number(row[5]) }));
  } else {
    if (!Array.isArray(json.values)) throw new Error(json.message ?? 'No stock data returned. Check your API key.');
    bars = json.values.map((row: Record<string, string>) => ({ time: Date.parse((row['datetime'] ?? '').replace(' ', 'T') + ((row['datetime'] ?? '').includes(':') ? 'Z' : 'T00:00:00Z')) / 1000, open: Number(row['open']), high: Number(row['high']), low: Number(row['low']), close: Number(row['close']), volume: Number(row['volume'] ?? 0) })).reverse();
  }
  bars = bars.filter(b => Object.values(b).every(Number.isFinite)).sort((a, b) => a.time - b.time).filter((bar, i, all) => i === 0 || bar.time !== all[i - 1]?.time);
  if (!bars.length) throw new Error('No valid candles returned by the market provider.');
  return { bars, source: crypto ? 'binance' : 'twelve', loadedAt: Date.now() };
}
const mtfCache = new Map<string, { at: number; value: Record<Timeframe, MarketResult> }>();
export async function fetchMTF(symbol: string, key: string): Promise<Record<Timeframe, MarketResult>> {
  const id = `${symbol}:${key}`;
  const cached = mtfCache.get(id);
  if (cached && Date.now() - cached.at < MTF_CACHE_MS) return cached.value;
  const results = await Promise.all(TIMEFRAMES.map(tf => fetchMarketData(symbol, tf, key)));
  const value = Object.fromEntries(TIMEFRAMES.map((tf, i) => [tf, results[i]])) as Record<Timeframe, MarketResult>;
  mtfCache.set(id, { at: Date.now(), value });
  return value;
}
export type SymbolMatch = { symbol: string; name: string; exchange: string; type: string; country: string };
const PRIORITY = ['NASDAQ', 'NYSE', 'NYSE ARCA', 'NYSEARCA', 'CBOE', 'BATS', 'AMEX'];
export function rankMatches(list: SymbolMatch[]): SymbolMatch[] {
  const score = (m: SymbolMatch) => { const ex = PRIORITY.indexOf(m.exchange.toUpperCase()); return (ex >= 0 ? 0 : m.country === 'United States' ? 10 : 20) + (/etf/i.test(m.type) ? 0 : 1); };
  return [...list].sort((a, b) => score(a) - score(b));
}
export async function searchSymbols(query: string, apiKey: string, signal?: AbortSignal): Promise<SymbolMatch[]> {
  const q = query.trim();
  if (!q || !apiKey.trim()) return [];
  const params = new URLSearchParams({ symbol: q, outputsize: '12', apikey: apiKey.trim() });
  const res = await fetch(`https://api.twelvedata.com/symbol_search?${params}`, signal ? { signal } : {});
  if (!res.ok) throw new Error(`Symbol search returned ${res.status}.`);
  const json = await res.json();
  if (!Array.isArray(json.data)) return [];
  return rankMatches(json.data.map((d: Record<string, string>) => ({ symbol: d['symbol'] ?? '', name: d['instrument_name'] ?? '', exchange: d['exchange'] ?? '', type: d['instrument_type'] ?? '', country: d['country'] ?? '' })).filter((m: SymbolMatch) => m.symbol));
}
/** US regular session: 9:30–16:00 America/New_York, Mon–Fri (holidays not tracked). */
export function isUSMarketOpen(now: Date = new Date()): boolean {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now).map(p => [p.type, p.value]));
  if (parts['weekday'] === 'Sat' || parts['weekday'] === 'Sun') return false;
  const mins = (Number(parts['hour']) % 24) * 60 + Number(parts['minute']);
  return mins >= 570 && mins < 960;
}
export function normalizeSymbol(value: string): string { return value.trim().toUpperCase().replace(/[^A-Z0-9.\-/:]/g, ''); }
