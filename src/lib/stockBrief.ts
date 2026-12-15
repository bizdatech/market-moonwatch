import type { AnalysisSnapshot } from './tradeoffAnalysis';

export type LevelSource = 'support zone' | 'resistance zone' | 'chart zone' | 'VWAP' | 'trend line' | 'lower band' | 'upper band' | 'Fibonacci' | 'swing low' | 'swing high' | 'recent low' | 'recent high' | 'measured move';
export type Level = { price: number; source: LevelSource };
export type TieredLevel = { low: number; high: number; source: string };
export type PivotSignal = { label: 'Bottom Buy' | 'Top Sell'; price: number; barsAgo: number; confirmed: boolean; divergence: boolean };

/** Levels, signals and tiered buy/sell prices computed in code, so the AI quotes real numbers. */
export type TradePlan = {
  timeframe: string;
  chartTrend: 'UPTREND' | 'DOWNTREND' | null;
  atr: number | null;
  support: Level | null;
  resistance: Level | null;
  pivot: PivotSignal | null;
  smartMoney: { label: 'Smart Money In' | 'Smart Money Out'; barsAgo: number } | null;
  l1Buy: TieredLevel | null;
  l2Buy: (Level & { estimated?: boolean }) | null;
  l1Sell: Level | null;
  l2Sell: Level | null;
  invalidation: { price: number; basis: string } | null;
  verdict: 'Enter' | 'Wait' | 'Avoid';
  verdictReason: string;
  /** Latest Bottom Buy / Top Sell across Daily, 4H and 15m, with its cross-check against the tiered levels. */
  latestSignal: LatestSignal | null;
};
export type LatestSignal = {
  label: 'Bottom Buy' | 'Top Sell';
  price: number;
  timeframe: string;
  time: number;
  barsAgo: number;
  confirmed: boolean;
  flag: 'signal confirmed' | 'take profit watch' | null;
};

/** Only supports and resistances within this many ATRs of the current price are used; older, further levels are ignored. */
export const LEVEL_WINDOW_ATR = 3;
/** A level untouched for this many bars counts as fully stale and loses one ATR of priority to fresher levels. */
export const LEVEL_STALE_BARS = 60;
export type LevelCandidate = Level & { low?: number; high?: number; age?: number };

/**
 * Nearest real support (below price) or resistance (above price) inside the LEVEL_WINDOW_ATR window, preferring
 * recently touched levels. Returns null when no level sits in the window, so the brief prints "not available".
 */
export function pickLevel<T extends LevelCandidate>(candidates: T[], price: number, atr: number | null, side: 'support' | 'resistance'): T | null {
  const unit = atr && atr > 0 ? atr : price * 0.02;
  const reach = unit * LEVEL_WINDOW_ATR;
  let best: T | null = null; let bestScore = Infinity;
  for (const c of candidates) {
    // A zone counts by its near edge: its top for support, its bottom for resistance.
    const edge = side === 'support' ? c.high ?? c.price : c.low ?? c.price;
    const distance = side === 'support' ? price - edge : edge - price;
    if (!Number.isFinite(distance) || distance < -price * 0.0005 || distance > reach) continue;
    const score = Math.max(distance, 0) / unit + Math.min(1, (c.age ?? 0) / LEVEL_STALE_BARS);
    if (score < bestScore) { best = c; bestScore = score; }
  }
  return best;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Signal bar time in US Eastern time, e.g. "11 Dec 14:30 ET", easy to read aloud. */
export function fmtSignalTime(unixSeconds: number): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(unixSeconds * 1000));
  const get = (k: string) => parts.find(x => x.type === k)?.value ?? '';
  return `${Number(get('day'))} ${MONTHS[Number(get('month')) - 1] ?? ''} ${String(Number(get('hour')) % 24).padStart(2, '0')}:${get('minute')} ET`;
}

/** Clear prices for reading aloud: 2 decimals from $1 up, 4 decimals below $1. */
export const fmtPrice = (n: number | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(n) ? 'not available' : '$' + (Math.abs(n) >= 1 ? n.toFixed(2) : n.toFixed(4));

const NA = 'not available';
const trendWord = (t: 'UPTREND' | 'DOWNTREND' | null | undefined) => (t === 'UPTREND' ? 'up' : t === 'DOWNTREND' ? 'down' : NA);
const barsWord = (n: number) => (n === 0 ? 'on the latest bar' : n === 1 ? '1 bar ago' : `${n} bars ago`);

/** The fixed, spoken-friendly stock reply. Every number comes from the snapshot or the computed plan. */
export function formatStockBrief(s: AnalysisSnapshot): string {
  const p = s.plan ?? null;
  const tf = s.timeframes ?? null;
  const lines: string[] = [];
  const price = s.price;
  lines.push(`Price ${fmtPrice(price)}${s.changePct === null ? '' : `, ${s.changePct >= 0 ? 'up' : 'down'} ${Math.abs(s.changePct).toFixed(2)} percent`}${p ? ` on the ${p.timeframe} chart` : ''}.`);
  if (tf) lines.push(`Daily trend ${trendWord(tf.daily.trend)}, 4H trend ${trendWord(tf.h4.trend)}.`);
  else if (p?.chartTrend) lines.push(`Daily and 4H trend ${NA}. The ${p.timeframe} chart trend is ${trendWord(p.chartTrend)}.`);
  else lines.push(`Daily and 4H trend ${NA}.`);
  lines.push(`Support ${p?.support ? `${fmtPrice(p.support.price)} (${p.support.source})` : NA}, resistance ${p?.resistance ? `${fmtPrice(p.resistance.price)} (${p.resistance.source})` : NA}.`);
  const v = s.vwap;
  if (v && v.value !== null && v.state !== 'n/a' && price !== null) {
    // Compare the same rounded numbers the brief prints, so the words can never contradict the figures.
    const shownPrice = Number(fmtPrice(price).slice(1)); const shownVwap = Number(fmtPrice(v.value).slice(1));
    if (shownPrice > shownVwap) lines.push(`Price is above VWAP${v.state === 'reclaimed' ? ', reclaimed today' : ''} at ${fmtPrice(v.value)}.`);
    else if (shownPrice < shownVwap) lines.push(`Price is below VWAP at ${fmtPrice(v.value)}.`);
    else lines.push(`Price is at VWAP, ${fmtPrice(v.value)}.`);
  } else lines.push(`VWAP ${NA}.`);
  const ls = p?.latestSignal ?? null;
  if (ls) {
    lines.push(`Latest signal: ${ls.label}, ${ls.label === 'Bottom Buy' ? 'bottom' : 'top'}, at ${fmtPrice(ls.price)} on ${ls.timeframe}, ${fmtSignalTime(ls.time)}, ${barsWord(ls.barsAgo)}, ${ls.confirmed ? 'confirmed' : 'not confirmed yet'}${ls.flag ? `. Flag: ${ls.flag}` : ''}.`);
  } else lines.push(p ? 'Latest signal: no recent signal.' : `Latest signal: ${NA}.`);
  lines.push(`L1 Buy ${p?.l1Buy ? `${fmtPrice(p.l1Buy.low)} to ${fmtPrice(p.l1Buy.high)}` : NA} / L2 Buy ${p?.l2Buy ? fmtPrice(p.l2Buy.price) : NA} / L1 Sell ${p?.l1Sell ? fmtPrice(p.l1Sell.price) : NA} / L2 Sell ${p?.l2Sell ? fmtPrice(p.l2Sell.price) : NA}.`);
  if (p && (p.l1Buy || p.l1Sell)) lines.push('L1 Buy is the aggressive entry, L2 Buy the confirmation entry after L1 holds, L1 Sell the first profit target, L2 Sell the extended target.');
  const entryTop = p?.l1Buy ? Math.min(price ?? Infinity, p.l2Buy && p.l2Buy.price > p.l1Buy.high ? p.l2Buy.price : p.l1Buy.high) : null;
  const entry = p?.l1Buy && entryTop !== null ? `${fmtPrice(p.l1Buy.low)} to ${fmtPrice(Math.max(entryTop, p.l1Buy.low))}` : NA;
  lines.push(`Entry zone ${entry}. Invalidation ${p?.invalidation ? `${fmtPrice(p.invalidation.price)}, ${p.invalidation.basis}` : NA}.`);
  lines.push(p ? `Verdict: ${p.verdict}. ${p.verdictReason}` : `Verdict: ${NA}, because the chart data was not sent.`);
  return lines.join('\n');
}
