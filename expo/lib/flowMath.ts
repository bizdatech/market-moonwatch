export type FlowSeries = {
  symbol: string;
  sector: string;
  prevClose: number;
  open: number;
  last: number;
  times: number[];
  pct: number[];
};

export type Direction = "bull" | "bear" | "flat";
export const FLAT_BAND = 0.15;

export const pctFrom = (base: number, price: number) => (base > 0 ? ((price - base) / base) * 100 : 0);
export const direction = (pct: number): Direction => (pct > FLAT_BAND ? "bull" : pct < -FLAT_BAND ? "bear" : "flat");
export const lastPct = (s: FlowSeries) => s.pct[s.pct.length - 1] ?? 0;

export function buildFlowSeries(
  symbol: string,
  sector: string,
  prevClose: number,
  times: number[],
  closes: (number | null)[],
): FlowSeries | null {
  const t: number[] = [];
  const c: number[] = [];
  for (let i = 0; i < times.length; i++) {
    const time = times[i];
    const close = closes[i];
    if (typeof time === "number" && typeof close === "number" && Number.isFinite(close) && close > 0) {
      t.push(time);
      c.push(close);
    }
  }
  const open = c[0];
  const last = c[c.length - 1];
  if (open === undefined || last === undefined || c.length < 2) return null;
  return { symbol, sector, prevClose, open, last, times: t, pct: c.map((x) => pctFrom(open, x)) };
}

export function windowFlowSeries(s: FlowSeries, seconds: number): FlowSeries | null {
  const from = (s.times[s.times.length - 1] ?? 0) - seconds;
  const i = s.times.findIndex((t) => t >= from);
  if (i < 0 || s.times.length - i < 2) return null;
  const base = 1 + (s.pct[i] ?? 0) / 100;
  return {
    ...s,
    open: s.open * base,
    times: s.times.slice(i),
    pct: s.pct.slice(i).map((p) => ((1 + p / 100) / base - 1) * 100),
  };
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? (v[mid] ?? 0) : ((v[mid - 1] ?? 0) + (v[mid] ?? 0)) / 2;
}

export type SectorFlow = {
  sector: string;
  median: number;
  up: number;
  down: number;
  flat: number;
  count: number;
  stocks: FlowSeries[];
};

export function computeSectors(list: FlowSeries[]): SectorFlow[] {
  const groups = new Map<string, FlowSeries[]>();
  for (const s of list) {
    const arr = groups.get(s.sector);
    if (arr) arr.push(s);
    else groups.set(s.sector, [s]);
  }
  return [...groups.entries()]
    .map(([sector, items]) => {
      const sorted = [...items].sort((a, b) => lastPct(b) - lastPct(a));
      let up = 0;
      let down = 0;
      let flat = 0;
      for (const s of sorted) {
        const d = direction(lastPct(s));
        if (d === "bull") up++;
        else if (d === "bear") down++;
        else flat++;
      }
      return { sector, median: median(sorted.map(lastPct)), up, down, flat, count: sorted.length, stocks: sorted };
    })
    .sort((a, b) => b.median - a.median);
}

export function computeLeaders(list: FlowSeries[], n: number) {
  const sorted = [...list].sort((a, b) => lastPct(b) - lastPct(a));
  return {
    bulls: sorted.filter((s) => direction(lastPct(s)) === "bull").slice(0, n),
    bears: sorted.filter((s) => direction(lastPct(s)) === "bear").reverse().slice(0, n),
  };
}