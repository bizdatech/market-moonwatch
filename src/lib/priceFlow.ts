/** Pure maths for the Price Flow board. Everything here is derived from prices only — no options or positioning data. */
export type FlowSeries = { symbol: string; sector: string; prevClose: number; open: number; last: number; times: number[]; pct: number[] };
export type Direction = "bull" | "bear" | "flat";
/** Moves smaller than this (in %) from the session start count as flat. */
export const FLAT_BAND = 0.15;

export const pctFrom = (base: number, price: number) => (base > 0 ? ((price - base) / base) * 100 : 0);
export const direction = (pct: number): Direction => (pct > FLAT_BAND ? "bull" : pct < -FLAT_BAND ? "bear" : "flat");
export const lastPct = (s: FlowSeries) => s.pct[s.pct.length - 1] ?? 0;

/** Turns raw 5-minute closes into a path measured in % from the first price of the session. Missing bars are skipped, never invented. */
export function buildSeries(symbol: string, sector: string, prevClose: number, times: number[], closes: (number | null)[]): FlowSeries | null {
  const t: number[] = []; const c: number[] = [];
  for (let i = 0; i < times.length; i++) {
    const time = times[i]; const close = closes[i];
    if (typeof time === "number" && typeof close === "number" && Number.isFinite(close) && close > 0) { t.push(time); c.push(close); }
  }
  const open = c[0]; const last = c[c.length - 1];
  if (open === undefined || last === undefined || c.length < 2) return null;
  return { symbol, sector, prevClose, open, last, times: t, pct: c.map((x) => pctFrom(open, x)) };
}

/** The same path cut to its last `seconds` and re-measured from the first price inside that window. */
export function windowSeries(s: FlowSeries, seconds: number): FlowSeries | null {
  const from = (s.times[s.times.length - 1] ?? 0) - seconds;
  const i = s.times.findIndex((t) => t >= from);
  if (i < 0 || s.times.length - i < 2) return null;
  const base = 1 + (s.pct[i] ?? 0) / 100;
  return { ...s, open: s.open * base, times: s.times.slice(i), pct: s.pct.slice(i).map((p) => ((1 + p / 100) / base - 1) * 100) };
}

export function breadth(list: FlowSeries[]) {
  let up = 0, down = 0, flat = 0;
  for (const s of list) { const d = direction(lastPct(s)); if (d === "bull") up++; else if (d === "bear") down++; else flat++; }
  return { up, down, flat };
}

const median = (values: number[]) => {
  if (!values.length) return 0;
  const v = [...values].sort((a, b) => a - b); const mid = Math.floor(v.length / 2);
  return v.length % 2 ? (v[mid] ?? 0) : ((v[mid - 1] ?? 0) + (v[mid] ?? 0)) / 2;
};

export type SectorFlow = { sector: string; median: number; up: number; down: number; flat: number; count: number };
/** One row per industry, strongest first. Median is used so one runaway stock cannot paint a whole industry. */
export function sectorFlow(list: FlowSeries[]): SectorFlow[] {
  const groups = new Map<string, FlowSeries[]>();
  for (const s of list) groups.set(s.sector, [...(groups.get(s.sector) ?? []), s]);
  return [...groups.entries()]
    .map(([sector, items]) => ({ sector, median: median(items.map(lastPct)), ...breadth(items), count: items.length }))
    .sort((a, b) => b.median - a.median);
}

/** All stocks in one industry, sorted from strongest gainer to biggest loser (including flat stocks). */
export function sectorStocks(list: FlowSeries[], sector: string): FlowSeries[] {
  return list.filter((s) => s.sector === sector).sort((a, b) => lastPct(b) - lastPct(a));
}

/** Strongest risers and fallers. A stock must actually be outside the flat band to be named. */
export function leaders(list: FlowSeries[], n: number) {
  const sorted = [...list].sort((a, b) => lastPct(b) - lastPct(a));
  return {
    bulls: sorted.filter((s) => direction(lastPct(s)) === "bull").slice(0, n),
    bears: sorted.filter((s) => direction(lastPct(s)) === "bear").reverse().slice(0, n),
  };
}

/** Tags are reserved for stocks not already shown in the right-hand mover cards. */
export function unlistedTags(list: FlowSeries[], count: number) {
  const top = leaders(list, count);
  const listed = new Set([...top.bulls, ...top.bears].map(s => s.symbol));
  const rest = list.filter(s => !listed.has(s.symbol));
  const next = leaders(rest, count);
  return [...next.bulls, ...next.bears];
}

export type FlowPoint = { x: number; y: number };
/** Pixel-distance to actual sampled curves, including the tunnel and fan-out. */
export function nearestFlowPath(paths: Map<string, FlowPoint[]>, pointer: FlowPoint, scale: FlowPoint, radius = 14) {
  let best: string | null = null, gap = radius * radius;
  for (const [symbol, points] of paths) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i]; if (!a || !b) continue;
      const ax = a.x * scale.x, ay = a.y * scale.y;
      const dx = (b.x - a.x) * scale.x, dy = (b.y - a.y) * scale.y;
      const t = Math.min(1, Math.max(0, ((pointer.x - ax) * dx + (pointer.y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = (pointer.x - ax - t * dx) ** 2 + (pointer.y - ay - t * dy) ** 2;
      if (d < gap) { gap = d; best = symbol; }
    }
  }
  return best;
}

export type Check = { label: string; pass: boolean };
/** Four price-only agreement checks for one stock. This is not a forecast and not an options signal. */
export function priceChecks(s: FlowSeries, sectorMedian: number): { checks: Check[]; passed: number } {
  const now = lastPct(s); const dir = direction(now); const sign = dir === "bear" ? -1 : 1;
  const lastTime = s.times[s.times.length - 1] ?? 0;
  let hourAgo = s.pct[0] ?? 0;
  for (let i = 0; i < s.times.length; i++) { if ((s.times[i] ?? 0) <= lastTime - 3600) hourAgo = s.pct[i] ?? hourAgo; }
  const extreme = sign > 0 ? Math.max(...s.pct) : Math.min(...s.pct);
  const checks: Check[] = dir === "flat"
    ? [
        { label: "Moving away from the open", pass: false },
        { label: "Last hour agrees", pass: false },
        { label: "Industry agrees", pass: false },
        { label: "Holding most of the move", pass: false },
      ]
    : [
        { label: "Agrees with the move since yesterday's close", pass: sign * pctFrom(s.prevClose, s.last) > 0 },
        { label: "Last hour agrees", pass: sign * (now - hourAgo) > 0 },
        { label: "Industry agrees", pass: sign * sectorMedian > 0 },
        { label: "Holding most of the move", pass: Math.abs(now) >= Math.abs(extreme) * 0.5 },
      ];
  return { checks, passed: checks.filter((c) => c.pass).length };
}
