import type { Bar } from "@/services/marketData";

export type Settings = {
  apiKey: string;
  zones: boolean;
  trendlines: boolean;
  fibonacci: boolean;
  labels: boolean;
  ema: boolean;
  volume: boolean;
  dashboard: boolean;
  trendBox: boolean;
  diagnostic: boolean;
  swingLength: number;
  trendSwingLen: number;
  emaFast: number;
  emaSlow: number;
  emaLong: number;
  rsiLength: number;
  adxLength: number;
  adxThreshold: number;
  squeezeLength: number;
  momentumLength: number;
  relativeVolumeLength: number;
  sigLevel: number;
  srMergeATR: number;
  srHalfHeightATR: number;
  srMaxZones: number;
  srMinTouches: number;
  fib236: boolean;
  fib382: boolean;
  fib500: boolean;
  fib618: boolean;
  fib786: boolean;
  chineseLabels: boolean;
  len: number;
  bandMult: number;
  arrowMult: number;
  volMult: number;
  pivLen: number;
  minConfluence: number;
  warnATR: number;
  customFilter: string;
};

export const defaultSettings: Settings = {
  apiKey: "",
  zones: true,
  trendlines: true,
  fibonacci: true,
  labels: true,
  ema: true,
  volume: true,
  dashboard: true,
  trendBox: true,
  diagnostic: true,
  swingLength: 10,
  trendSwingLen: 12,
  emaFast: 21,
  emaSlow: 50,
  emaLong: 200,
  rsiLength: 14,
  adxLength: 14,
  adxThreshold: 22,
  squeezeLength: 20,
  momentumLength: 10,
  relativeVolumeLength: 20,
  sigLevel: 1,
  srMergeATR: 1.2,
  srHalfHeightATR: 0.25,
  srMaxZones: 6,
  srMinTouches: 2,
  fib236: false,
  fib382: true,
  fib500: true,
  fib618: true,
  fib786: false,
  chineseLabels: false,
  len: 30,
  bandMult: 1.5,
  arrowMult: 1.75,
  volMult: 2,
  pivLen: 5,
  minConfluence: 7,
  warnATR: 2.5,
  customFilter: "",
};

export type ZoneRole = "support" | "resistance" | "inside";

export type Zone = {
  start: number;
  startIndex?: number;
  top: number;
  bottom: number;
  kind: ZoneRole;
  touches: number;
  tested: boolean;
  retired?: number;
  retiredIndex?: number;
};

export type Metric = {
  name: string;
  state: string;
  detail: string;
  tone?: "up" | "down" | "gold" | "muted";
  divider?: boolean;
};

export type Point = { time: number; price: number };

export type TrendRay = {
  kind: "resistance" | "support";
  p1: Point & { index: number };
  p2: Point & { index: number };
  color: string;
};

export type Signal = {
  time: number;
  price: number;
  text: string;
  kind: "up" | "down" | "gold";
  color?: string;
  pos?: "above" | "below";
  pill?: boolean;
};

export type EngineOutput = {
  price: number;
  change: number;
  trend: "UPTREND" | "DOWNTREND";
  metrics: Metric[];
  zones: Zone[];
  diagLines: TrendRay[];
  emas: {
    fast: { time: number; value: number }[];
    slow: { time: number; value: number }[];
    long: { time: number; value: number }[];
  };
  mid: { time: number; value: number; rising: boolean }[];
  upper: { time: number; value: number }[];
  lower: { time: number; value: number }[];
  midLast: number;
  fib: { time: number; startIndex?: number; ratio: number; price: number }[];
  signals: Signal[];
  buy: number;
  sell: number;
  aMid: number;
  oldBuy: Point | null;
  oldSell: Point | null;
};

export const emaArr = (v: number[], p: number) => {
  const k = 2 / (Math.max(1, p) + 1);
  const out: number[] = [];
  for (let i = 0; i < v.length; i++) {
    const x = v[i]!;
    out.push(i === 0 ? x : out[i - 1]! + k * (x - out[i - 1]!));
  }
  return out;
};

const rma = (v: number[], p: number) => {
  const period = Math.max(1, p);
  const out: number[] = [];
  for (let i = 0; i < v.length; i++) {
    const x = v[i]!;
    out.push(i === 0 ? x : out[i - 1]! + (x - out[i - 1]!) / period);
  }
  return out;
};

const sma = (v: number[], i: number, p: number) => {
  const start = Math.max(0, i - Math.max(1, p) + 1);
  let sum = 0;
  let count = 0;
  for (let k = start; k <= i && k < v.length; k++) {
    sum += v[k]!;
    count++;
  }
  return count ? sum / count : 0;
};

const std = (v: number[], i: number, p: number) => {
  const m = sma(v, i, p);
  const start = Math.max(0, i - Math.max(1, p) + 1);
  let sumSq = 0;
  let count = 0;
  for (let k = start; k <= i && k < v.length; k++) {
    const d = v[k]! - m;
    sumSq += d * d;
    count++;
  }
  return Math.sqrt(count ? sumSq / count : 0);
};

export const atrArr = (bars: Bar[], p: number) =>
  rma(
    bars.map((b, i) => {
      const pc = bars[i - 1]?.close ?? b.close;
      return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    }),
    p,
  );

const isPivot = (bars: Bar[], i: number, n: number, hi: boolean) => {
  if (i - n < 0 || i + n >= bars.length) return false;
  const v = hi ? bars[i]!.high : bars[i]!.low;
  for (let j = i - n; j <= i + n; j++) {
    if (j === i) continue;
    const w = hi ? bars[j]!.high : bars[j]!.low;
    if (hi ? w > v : w < v) return false;
  }
  return true;
};

export const zoneRole = (close: number, z: { top: number; bottom: number }): ZoneRole =>
  close > z.top ? "support" : close < z.bottom ? "resistance" : "inside";

export const grade = (cf: number) => (cf >= 9 ? "A+" : cf >= 7 ? "A" : cf >= 5 ? "B" : cf >= 3 ? "C" : "D");

export function verdict(bull: number, bear: number, squeeze: boolean, adx: number, thr: number, minCf = 7) {
  const adxTrending = adx > thr;
  if (bull >= minCf && bull - bear >= 3) return "✓ HIGH CONFIDENCE LONG";
  if (bear >= minCf && bear - bull >= 3) return "✓ HIGH CONFIDENCE SHORT";
  if (squeeze) return "● SQUEEZE";
  if (!adxTrending) return "✕ WEAK TREND";
  if (bull >= 5 && bull > bear) return "△ LEAN LONG";
  if (bear >= 5 && bear > bull) return "▽ LEAN SHORT";
  if (Math.abs(bull - bear) <= 1 && bull >= 3) return "✕ MIXED";
  return "✕ NO CLEAR EDGE";
}

export function bizTrendEngine(bars: Bar[], s: Settings): EngineOutput | null {
  const n = bars.length;
  const last = bars.at(-1);
  const previous = bars.at(-2);
  if (!last || !previous || n < 3) return null;

  const L = n - 1;
  const close = bars.map((b) => b.close);
  const volsAll = bars.map((b) => b.volume);

  const atr = atrArr(bars, 14);
  const atrL = atr[L]! || Math.max(last.high - last.low, last.close * 0.01);

  const midA = emaArr(emaArr(close, s.len), s.len);
  const mid = bars.map((b, i) => ({
    time: b.time,
    value: midA[i]!,
    rising: i > 0 ? midA[i]! > midA[i - 1]! : true,
  }));
  const upper = bars.map((b, i) => ({ time: b.time, value: midA[i]! + s.bandMult * atr[i]! }));
  const lower = bars.map((b, i) => ({ time: b.time, value: midA[i]! - s.bandMult * atr[i]! }));

  const aMidA = emaArr(emaArr(close, 26), 26);
  const buyA = aMidA.map((m, i) => m + atr[i]! * s.arrowMult * s.sigLevel);
  const sellA = aMidA.map((m, i) => m - atr[i]! * s.arrowMult * s.sigLevel);

  const ef = emaArr(close, s.emaFast);
  const es = emaArr(close, s.emaSlow);
  const el = emaArr(close, s.emaLong);
  const series = (a: number[]) => bars.map((b, i) => ({ time: b.time, value: a[i]! }));

  const rising = mid[L]!.rising;
  const trend = rising ? "UPTREND" : "DOWNTREND";

  // 1. Biz S/R Zones from swing pivots, merged by ATR distance (preserving bar index for scroll stability)
  const zLen = Math.max(2, Math.min(s.swingLength, Math.floor((n - 2) / 3)));
  const rawZones: { time: number; startIndex: number; price: number; touches: number }[] = [];
  for (let i = zLen; i < n - zLen; i++) {
    for (const hi of [true, false]) {
      if (isPivot(bars, i, zLen, hi)) {
        const p = hi ? bars[i]!.high : bars[i]!.low;
        const hit = rawZones.find((z) => Math.abs(z.price - p) <= s.srMergeATR * atrL);
        if (hit) {
          hit.price = (hit.price * hit.touches + p) / (hit.touches + 1);
          hit.touches++;
        } else {
          rawZones.push({ time: bars[i]!.time, startIndex: i, price: p, touches: 1 });
        }
      }
    }
  }
  const qualified = rawZones.filter((z) => z.touches >= s.srMinTouches);
  const zoneSource = qualified.length > 0 ? qualified : rawZones;
  const zones: Zone[] = zoneSource
    .sort((a, b) => b.time - a.time)
    .slice(0, s.srMaxZones)
    .map((z) => {
      const half = s.srHalfHeightATR * atrL;
      const top = z.price + half;
      const bottom = z.price - half;
      return {
        start: z.time,
        startIndex: z.startIndex,
        top,
        bottom,
        touches: z.touches,
        tested: z.touches > 1,
        kind: zoneRole(last.close, { top, bottom }),
      };
    });

  // 2. Diagonal Pivot Trendlines (crimson resistance ray + olive/gold support ray)
  const diagLines: TrendRay[] = [];
  if (s.trendlines) {
    const pLen = Math.max(3, Math.min(s.swingLength, Math.floor((n - 2) / 4)));
    const pivHi: { index: number; time: number; price: number }[] = [];
    const pivLo: { index: number; time: number; price: number }[] = [];
    for (let i = pLen; i < n - pLen; i++) {
      if (isPivot(bars, i, pLen, true)) pivHi.push({ index: i, time: bars[i]!.time, price: bars[i]!.high });
      if (isPivot(bars, i, pLen, false)) pivLo.push({ index: i, time: bars[i]!.time, price: bars[i]!.low });
    }
    if (pivHi.length >= 2) {
      const p1 = pivHi.at(-2)!;
      const p2 = pivHi.at(-1)!;
      if (p2.index > p1.index) diagLines.push({ kind: "resistance", p1, p2, color: "#c2185b" });
    }
    if (pivLo.length >= 2) {
      const p1 = pivLo.at(-2)!;
      const p2 = pivLo.at(-1)!;
      if (p2.index > p1.index) diagLines.push({ kind: "support", p1, p2, color: "#827717" });
    }
  }

  // 3. Optional user filter from the Pine/Code drawer
  type Filter = (bar: Bar, state: Record<string, unknown>) => boolean;
  let filter: Filter | null = null;
  if (s.customFilter.trim()) {
    try {
      filter = new Function("bar", "state", s.customFilter) as unknown as Filter;
    } catch {
      filter = null;
    }
  }
  const pass = (i: number, side: "buy" | "sell") => {
    if (!filter) return true;
    try {
      return filter(bars[i]!, { side, index: i, mid: midA[i], atr: atr[i], buy: buyA[i], sell: sellA[i] }) !== false;
    } catch {
      return true;
    }
  };

  // 4. BUY / SELL arrow crosses
  const signals: Signal[] = [];
  let bullSignal: Point | null = null;
  let bearSignal: Point | null = null;
  let bullIdx = -1;
  let bearIdx = -1;
  for (let i = 1; i < n; i++) {
    if (close[i - 1]! <= buyA[i - 1]! && close[i]! > buyA[i]! && pass(i, "buy")) {
      bullSignal = { time: bars[i]!.time, price: bars[i]!.low };
      bullIdx = i;
      signals.push({ ...bullSignal, text: "BUY ▲", kind: "up" });
    }
    if (close[i - 1]! >= sellA[i - 1]! && close[i]! < sellA[i]! && pass(i, "sell")) {
      bearSignal = { time: bars[i]!.time, price: bars[i]!.high };
      bearIdx = i;
      signals.push({ ...bearSignal, text: "SELL ▼", kind: "down" });
    }
  }

  // 5. TOP / BOT reversal markers (O(N), zero array slicing)
  const zh = s.chineseLabels;
  const P = Math.max(2, s.pivLen);
  for (let p = P; p < n - P; p++) {
    if (isPivot(bars, p, P, true) && bars[p]!.high > upper[p]!.value) {
      signals.push({
        time: bars[p]!.time,
        price: bars[p]!.high,
        text: `${zh ? "卖顶" : "TOP"} ${bars[p]!.high.toFixed(2)}`,
        kind: "down",
        color: "#00e5ff",
        pos: "above",
      });
    }
    if (isPivot(bars, p, P, false) && bars[p]!.low < lower[p]!.value) {
      signals.push({
        time: bars[p]!.time,
        price: bars[p]!.low,
        text: `${zh ? "买底" : "BOT"} ${bars[p]!.low.toFixed(2)}`,
        kind: "up",
        color: "#ff5252",
        pos: "below",
      });
    }
  }

  // 6. Institutional volume (>70% close-strength filter), breakouts, retests, and trend flips
  let brkLevel = 0;
  let brkDir = 0;
  let brkIdx = -99;
  for (let i = 21; i < n; i++) {
    const b = bars[i]!;
    const avg = sma(volsAll, i - 1, 20);
    const rng = b.high - b.low;
    if (avg > 0 && rng > 0 && b.volume > s.volMult * avg) {
      if ((b.close - b.low) / rng > 0.7) {
        signals.push({
          time: b.time,
          price: b.low,
          text: zh ? "机构进" : "INST IN",
          kind: "gold",
          color: "#e040fb",
          pos: "below",
        });
      } else if ((b.high - b.close) / rng > 0.7) {
        signals.push({
          time: b.time,
          price: b.high,
          text: zh ? "机构出" : "INST OUT",
          kind: "gold",
          color: "#e040fb",
          pos: "above",
        });
      }
    }

    let hi = -Infinity;
    let lw = Infinity;
    for (let k = i - 20; k < i; k++) {
      if (bars[k]!.high > hi) hi = bars[k]!.high;
      if (bars[k]!.low < lw) lw = bars[k]!.low;
    }

    const stretched = Math.abs(b.close - midA[i]!) > s.warnATR * atr[i]!;
    if (b.close > hi && close[i - 1]! <= hi && brkDir !== 1) {
      brkLevel = hi;
      brkDir = 1;
      brkIdx = i;
      signals.push({
        time: b.time,
        price: b.high,
        text: `BREAKOUT ▲${stretched ? " ⚠ STRETCHED" : ""}`,
        kind: "up",
        pos: "above",
        pill: true,
      });
    } else if (b.close < lw && close[i - 1]! >= lw && brkDir !== -1) {
      brkLevel = lw;
      brkDir = -1;
      brkIdx = i;
      signals.push({
        time: b.time,
        price: b.low,
        text: `BREAKOUT ▼${stretched ? " ⚠ STRETCHED" : ""}`,
        kind: "down",
        pos: "below",
        pill: true,
      });
    } else if (brkDir === 1 && i - brkIdx > 1 && i - brkIdx <= 10 && b.low <= brkLevel && b.close > brkLevel) {
      signals.push({ time: b.time, price: b.low, text: "RETEST ▲", kind: "up", pos: "below", pill: true });
      brkIdx = -99;
    } else if (brkDir === -1 && i - brkIdx > 1 && i - brkIdx <= 10 && b.high >= brkLevel && b.close < brkLevel) {
      signals.push({ time: b.time, price: b.high, text: "RETEST ▼", kind: "down", pos: "above", pill: true });
      brkIdx = -99;
    }

    if (mid[i]!.rising !== mid[i - 1]!.rising) {
      signals.push(
        mid[i]!.rising
          ? { time: b.time, price: b.low, text: "UPTREND ▲", kind: "up", pos: "below", pill: true }
          : { time: b.time, price: b.high, text: "DOWNTREND ▼", kind: "down", pos: "above", pill: true },
      );
    }
  }

  // 7. Auto Fibonacci on latest confirmed trend swing
  const fib: EngineOutput["fib"] = [];
  const T = Math.max(2, Math.min(s.trendSwingLen, Math.floor((n - 2) / 3)));
  let pi = -1;
  for (let i = n - 1 - T; i >= T; i--) {
    if (isPivot(bars, i, T, !rising)) {
      pi = i;
      break;
    }
  }
  if (pi >= 0) {
    const anchor = rising ? bars[pi]!.low : bars[pi]!.high;
    let ext = anchor;
    for (let k = pi; k < n; k++) {
      if (rising && bars[k]!.high > ext) ext = bars[k]!.high;
      if (!rising && bars[k]!.low < ext) ext = bars[k]!.low;
    }
    const range = Math.abs(ext - anchor);
    const ratios = (
      [
        [0.236, s.fib236],
        [0.382, s.fib382],
        [0.5, s.fib500],
        [0.618, s.fib618],
        [0.786, s.fib786],
      ] as const
    )
      .filter((r) => r[1])
      .map((r) => r[0]);
    for (const r of ratios) {
      fib.push({
        time: bars[pi]!.time,
        startIndex: pi,
        ratio: r,
        price: rising ? ext - range * r : ext + range * r,
      });
    }
  }

  // 8. Dashboard Indicators & Confluence Scoring
  const ch = close.map((c, i) => (i ? c - close[i - 1]! : 0));
  const g = rma(
    ch.map((x) => Math.max(x, 0)),
    s.rsiLength,
  );
  const lo = rma(
    ch.map((x) => Math.max(-x, 0)),
    s.rsiLength,
  );
  const rsi = lo[L] === 0 ? 100 : 100 - 100 / (1 + g[L]! / lo[L]!);

  const pdm = bars.map((b, i) => {
    if (!i) return 0;
    const u = b.high - bars[i - 1]!.high;
    const d = bars[i - 1]!.low - b.low;
    return u > d && u > 0 ? u : 0;
  });
  const mdm = bars.map((b, i) => {
    if (!i) return 0;
    const u = b.high - bars[i - 1]!.high;
    const d = bars[i - 1]!.low - b.low;
    return d > u && d > 0 ? d : 0;
  });
  const atrA = atrArr(bars, s.adxLength);
  const pdi = rma(pdm, s.adxLength).map((v, i) => (100 * v) / (atrA[i]! || 1));
  const mdi = rma(mdm, s.adxLength).map((v, i) => (100 * v) / (atrA[i]! || 1));
  const adx = rma(
    pdi.map((p, i) => (100 * Math.abs(p - mdi[i]!)) / (p + mdi[i]! || 1)),
    s.adxLength,
  )[L]!;

  const atrS = atrArr(bars, s.squeezeLength);
  const sqzAt = (i: number) => 2 * std(close, i, s.squeezeLength) < 1.5 * atrS[i]!;
  const squeeze = sqzAt(L);
  const released = !squeeze && sqzAt(L - 1);

  const mom = close[L]! - close[Math.max(0, L - s.momentumLength)]!;
  const relVol = volsAll[L]! / (sma(volsAll, L - 1, s.relativeVolumeLength) || 1);

  let hh = -Infinity;
  let ll = Infinity;
  for (let k = Math.max(0, L - 20); k < L; k++) {
    if (bars[k]!.high > hh) hh = bars[k]!.high;
    if (bars[k]!.low < ll) ll = bars[k]!.low;
  }

  const engulfUp = last.close > last.open && previous.close < previous.open && last.close >= previous.open;
  const engulfDn = last.close < last.open && previous.close > previous.open && last.close <= previous.open;
  const near = (role: ZoneRole) =>
    zones.some((z) => z.kind === role && Math.abs((role === "support" ? z.top : z.bottom) - last.close) <= 2 * atrL);

  const bullF: [string, boolean][] = [
    ["SUP", near("support")],
    ["BRK", last.close > hh],
    ["RET", bullIdx >= 0 && L - bullIdx <= 10],
    ["TRD", rising],
    ["MOM", mom > 0],
    ["PAT", engulfUp],
    ["VOL", relVol > 1 && last.close > last.open],
    ["EMA", ef[L]! > es[L]!],
    ["ADX", adx > s.adxThreshold && pdi[L]! > mdi[L]!],
    ["SQZ", released && mom > 0],
  ];
  const bearF: [string, boolean][] = [
    ["RES", near("resistance")],
    ["BRK", last.close < ll],
    ["RET", bearIdx >= 0 && L - bearIdx <= 10],
    ["TRD", !rising],
    ["MOM", mom < 0],
    ["PAT", engulfDn],
    ["VOL", relVol > 1 && last.close < last.open],
    ["EMA", ef[L]! < es[L]!],
    ["ADX", adx > s.adxThreshold && mdi[L]! > pdi[L]!],
    ["SQZ", released && mom < 0],
  ];

  const bull = bullF.filter((f) => f[1]).length;
  const bear = bearF.filter((f) => f[1]).length;
  const vrd = verdict(bull, bear, squeeze, adx, s.adxThreshold, s.minConfluence);
  const momChecks = [mom > 0, rsi > 50, ef[L]! > es[L]!, last.close > midA[L]!];
  const momBullCount = momChecks.filter(Boolean).length;
  const momBearCount = momChecks.length - momBullCount;
  const vTone = vrd.includes("LONG")
    ? ("up" as const)
    : vrd.includes("SHORT")
      ? ("down" as const)
      : vrd.includes("SQUEEZE")
        ? ("gold" as const)
        : ("muted" as const);

  const lastSig =
    bullIdx >= bearIdx
      ? bullIdx >= 0
        ? { s: "BUY ▲", i: bullIdx, t: "up" as const }
        : null
      : { s: "SELL ▼", i: bearIdx, t: "down" as const };
  const lead = lastSig?.t === "down" ? bearF : bullF;
  const midL = midA[L]!;
  const buy = buyA[L]!;
  const sell = sellA[L]!;
  const inside = zones.find((z) => z.kind === "inside");

  const metrics: Metric[] = [
    {
      name: "PRICE POSITION",
      state: inside
        ? "INSIDE ZONE"
        : near("support")
          ? "NEAR SUPPORT"
          : near("resistance")
            ? "NEAR RESISTANCE"
            : "BETWEEN ZONES",
      detail: `${zones.length} zones`,
      tone: inside ? "gold" : near("support") ? "up" : near("resistance") ? "down" : "muted",
    },
    {
      name: "TREND",
      state: trend + (rising ? " ▲" : " ▼"),
      detail: last.close > midL ? "Price above mid" : "Price below mid",
      tone: rising ? "up" : "down",
    },
    {
      name: "EMA TREND",
      state: ef[L]! > es[L]! ? "BULLISH" : "BEARISH",
      detail: `EMA ${s.emaFast} / ${s.emaSlow}`,
      tone: ef[L]! > es[L]! ? "up" : "down",
    },
    {
      name: "ADX",
      state: adx.toFixed(1),
      detail: adx > s.adxThreshold ? "Strong trend" : "Weak trend",
      tone: adx > s.adxThreshold ? "up" : "muted",
    },
    {
      name: "SQUEEZE",
      state: squeeze ? "ON" : released ? "RELEASED" : "OFF",
      detail: squeeze ? "Compression" : "Expansion",
      tone: squeeze || released ? "gold" : "muted",
    },
    {
      name: "MOMENTUM",
      state: mom > 0 ? "POSITIVE" : "NEGATIVE",
      detail: `${momBullCount}▲  ${momBearCount}▼`,
      tone: mom > 0 ? "up" : "down",
      divider: true,
    },
    {
      name: "RSI",
      state: rsi.toFixed(2),
      detail: rsi > 70 ? "Overbought" : rsi < 30 ? "Oversold" : rsi >= 50 ? "Bullish range" : "Bearish range",
      tone: rsi >= 50 ? "up" : "down",
    },
    {
      name: "REL VOLUME",
      state: `${relVol.toFixed(2)}×`,
      detail: relVol > 1 ? "Above average" : "Below average",
      tone: relVol > 1 ? "up" : "muted",
    },
    {
      name: "BULL SCORE",
      state: `${bull} / 10  •  ${Math.round(bull * 10)}%`,
      detail: `Grade ${grade(bull)}`,
      tone: "up",
      divider: true,
    },
    {
      name: "BEAR SCORE",
      state: `${bear} / 10  •  ${Math.round(bear * 10)}%`,
      detail: `Grade ${grade(bear)}`,
      tone: "down",
    },
    { name: "VERDICT", state: vrd, detail: `ADX ${adx.toFixed(0)}`, tone: vTone },
    {
      name: "LAST SIGNAL",
      state: lastSig?.s ?? "NONE",
      detail: lastSig ? `${L - lastSig.i} bars ago` : "—",
      tone: lastSig?.t ?? "muted",
      divider: true,
    },
    {
      name: "FACTORS",
      state:
        lead
          .filter((f) => f[1])
          .map((f) => `✓${f[0]}`)
          .join(" ") || "—",
      detail: lastSig?.t === "down" ? "Bear factors" : "Bull factors",
      tone: "muted",
    },
    {
      name: "ENTRY PRICE",
      state: lastSig ? close[lastSig.i]!.toFixed(2) : "—",
      detail: lastSig ? (lastSig.t === "up" ? "Buy level cross" : "Sell level cross") : "No signal",
      tone: "gold",
    },
    {
      name: "TREND LINE",
      state: rising ? "RISING ↗" : "FALLING ↘",
      detail: midL.toFixed(2),
      tone: rising ? "up" : "down",
    },
  ];

  return {
    price: last.close,
    change: previous.close ? ((last.close - previous.close) / previous.close) * 100 : 0,
    trend,
    metrics,
    zones,
    diagLines,
    emas: { fast: series(ef), slow: series(es), long: series(el) },
    mid,
    upper,
    lower,
    midLast: midL,
    fib,
    signals,
    buy,
    sell,
    aMid: aMidA[L]!,
    oldBuy: bullSignal,
    oldSell: bearSignal,
  };
}
