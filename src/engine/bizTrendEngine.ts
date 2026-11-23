import type { Bar } from '@/services/marketData';
export type Settings = { apiKey: string; zones: boolean; trendlines: boolean; fibonacci: boolean; labels: boolean; ema: boolean; volume: boolean; dashboard: boolean; trendBox: boolean; diagnostic: boolean; swingLength: number; emaFast: number; emaSlow: number; rsiLength: number; adxLength: number; adxThreshold: number; squeezeLength: number; momentumLength: number; relativeVolumeLength: number; merge: number; half: number; maxZones: number; touches: number };
export const defaultSettings: Settings = { apiKey: '', zones: true, trendlines: true, fibonacci: true, labels: true, ema: true, volume: true, dashboard: true, trendBox: true, diagnostic: true, swingLength: 10, emaFast: 21, emaSlow: 50, rsiLength: 14, adxLength: 14, adxThreshold: 25, squeezeLength: 20, momentumLength: 10, relativeVolumeLength: 20, merge: .5, half: .3, maxZones: 6, touches: 2 };
export type Zone = { start: number; top: number; bottom: number; kind: 'support' | 'resistance'; retired?: number; tested: boolean };
export type Metric = { name: string; state: string; detail: string; tone?: 'up' | 'down' | 'gold' | 'muted'; divider?: boolean };
export type EngineOutput = { price: number; change: number; trend: 'UPTREND' | 'DOWNTREND'; metrics: Metric[]; zones: Zone[]; emas: { fast: { time: number; value: number }[]; slow: { time: number; value: number }[] }; trendline: { from: { time: number; price: number }; to: { time: number; price: number } }; fib: { time: number; ratio: number; price: number }[]; signals: { time: number; price: number; text: string; kind: 'up' | 'down' | 'gold' }[]; buy: number; sell: number; oldBuy: { time: number; price: number }; oldSell: { time: number; price: number } };
// Presentation-only scaffolding. Replace with the user's exact 1-to-1 math specification.
// No scores or signals here should be interpreted as trading recommendations.
export function bizTrendEngine(bars: Bar[], settings: Settings): EngineOutput | null {
  const last = bars.at(-1); const previous = bars.at(-2); const first = bars[0];
  if (!last || !previous || !first) return null;
  const at = (offset: number) => bars[Math.max(0, bars.length - offset)] ?? first;
  const price = last.close;
  const rising = price >= at(40).close;
  const trend = rising ? 'UPTREND' : 'DOWNTREND';
  const low = Math.min(...bars.slice(-100).map(b => b.low));
  const high = Math.max(...bars.slice(-100).map(b => b.high));
  const span = high - low || price * .05;
  const ema = (period: number) => { let value = first.close; return bars.map(b => { value += 2 / (period + 1) * (b.close - value); return { time: b.time, value }; }); };
  const zones: Zone[] = [
    { start: at(115).time, top: low + span * .18, bottom: low + span * .10, kind: 'support', tested: true },
    { start: at(72).time, top: low + span * .49, bottom: low + span * .42, kind: 'support', tested: true },
    { start: at(95).time, top: high + span * .08, bottom: high, kind: 'resistance', tested: false },
    { start: at(165).time, top: low + span * .7, bottom: low + span * .65, kind: 'resistance', retired: at(67).time, tested: true },
  ].slice(0, settings.maxZones) as Zone[];
  const buy = low + span * .49; const sell = high;
  const tone = rising ? 'up' : 'down';
  const metrics: Metric[] = [
    { name: 'PRICE POSITION', state: 'ABOVE SUPPORT', detail: 'Between zones', tone: 'up' },
    { name: 'TREND', state: trend + (rising ? ' ▲' : ' ▼'), detail: 'Structure intact', tone },
    { name: 'EMA TREND', state: rising ? 'BULLISH' : 'BEARISH', detail: `EMA ${settings.emaFast} / ${settings.emaSlow}`, tone },
    { name: 'ADX', state: '28.6', detail: 'Strong trend', tone: 'up' },
    { name: 'SQUEEZE', state: 'RELEASED', detail: 'Expansion', tone: 'gold' },
    { name: 'MOMENTUM', state: rising ? 'POSITIVE' : 'NEGATIVE', detail: rising ? 'Accelerating ↑' : 'Falling ↓', tone, divider: true },
    { name: 'RSI', state: '61.42', detail: 'Bullish range', tone: 'up' },
    { name: 'REL VOLUME', state: '1.38×', detail: 'Above average', tone: 'up' },
    { name: 'BULL SCORE', state: '7 / 10', detail: '7 factors aligned', tone: 'up', divider: true },
    { name: 'BEAR SCORE', state: '2 / 10', detail: '2 factors aligned', tone: 'down' },
    { name: 'VERDICT', state: rising ? 'BULLISH BIAS' : 'BEARISH BIAS', detail: 'Await confirmation', tone },
    { name: 'LAST SIGNAL', state: 'RETEST ▲', detail: '12 bars ago', tone: 'up', divider: true },
    { name: 'FACTORS', state: 'TREND + VOL', detail: 'EMA · RSI · ADX', tone: 'muted' },
    { name: 'ENTRY PRICE', state: buy.toFixed(2), detail: 'Support retest', tone: 'gold' },
    { name: 'TREND LINE', state: rising ? 'RISING ↗' : 'FALLING ↘', detail: at(45).low.toFixed(2), tone },
  ];
  return { price, change: (price - previous.close) / previous.close * 100, trend, metrics, zones,
    emas: { fast: ema(settings.emaFast), slow: ema(settings.emaSlow) },
    trendline: { from: { time: at(94).time, price: rising ? at(94).low : at(94).high }, to: { time: at(28).time, price: rising ? at(28).low : at(28).high } },
    fib: [0, .236, .382, .5, .618, .786, 1].map(ratio => ({ time: at(85).time, ratio, price: high - span * ratio })),
    signals: [{ time: at(80).time, price: at(80).high, text: 'BREAKOUT ▲', kind: 'up' }, { time: at(28).time, price: at(28).low, text: 'RETEST ▲', kind: 'up' }, { time: at(110).time, price: at(110).low, text: 'INST IN', kind: 'up' }, { time: at(61).time, price: at(61).high, text: `TOP ${at(61).high.toFixed(2)}`, kind: 'gold' }, { time: at(97).time, price: at(97).low, text: `BOT ${at(97).low.toFixed(2)}`, kind: 'gold' }, { time: at(48).time, price: at(48).high, text: 'INST OUT', kind: 'down' }, { time: last.time, price: price, text: trend + (rising ? ' ▲' : ' ▼'), kind: rising ? 'up' : 'down' }],
    buy, sell, oldBuy: { time: at(80).time, price: at(80).close }, oldSell: { time: at(125).time, price: at(125).close } };
}
