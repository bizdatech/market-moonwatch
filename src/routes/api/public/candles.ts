import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { bizTrendEngine, defaultSettings } from "@/engine/bizTrendEngine";
import { signalStats } from "@/engine/signalStats";
import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import type { Bar } from "@/services/marketData";

const SYMBOL_RE = /^[A-Z0-9][A-Z0-9.\-]{0,19}$/;
const YAHOO_FALLBACK: Record<string, string[]> = {
  "730d": ["365d", "180d", "90d", "60d"],
  "5y": ["2y", "1y", "6mo"],
  "60d": ["30d", "10d"],
};

const BarSchema = z.object({
  time: z.number(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  volume: z.number(),
});

const PointSchema = z.object({
  time: z.number(),
  value: z.number(),
});

const MidPointSchema = z.object({
  time: z.number(),
  value: z.number(),
  rising: z.boolean(),
});

const SignalSchema = z.object({
  time: z.number(),
  price: z.number(),
  text: z.string(),
  kind: z.enum(["up", "down", "gold"]),
  pos: z.enum(["above", "below"]),
});

const SideStatsSchema = z.object({
  total: z.number(),
  wins: z.number(),
  losses: z.number(),
  open: z.number(),
  winRate: z.number(),
  avgMove: z.number(),
});

const CandlesOutputSchema = z.object({
  symbol: z.string(),
  mode: z.enum(["stocks", "crypto"]),
  tf: z.enum(["15m", "1h", "4h", "1d"]),
  pivLen: z.number(),
  feed: z.string(),
  price: z.number(),
  change: z.number(),
  trend: z.enum(["UPTREND", "DOWNTREND"]),
  buyLevel: z.number(),
  sellLevel: z.number(),
  midLast: z.number(),
  vwapLast: z.number().nullable(),
  bars: z.array(BarSchema),
  mid: z.array(MidPointSchema),
  upper: z.array(PointSchema),
  lower: z.array(PointSchema),
  vwap: z.array(PointSchema),
  signals: z.array(SignalSchema),
  stats: z.object({
    buy: SideStatsSchema,
    buyDiv: SideStatsSchema,
    sell: SideStatsSchema,
    target: z.number(),
    lookahead: z.number(),
  }),
});

function round4(n: number) {
  return Math.round(n * 10000) / 10000;
}

function aggregateBars(bars: Bar[], bucketSec: number): Bar[] {
  const out: Bar[] = [];
  for (const b of bars) {
    const key = Math.floor(b.time / bucketSec) * bucketSec;
    const last = out[out.length - 1];
    if (last && last.time === key) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume;
    } else {
      out.push({ ...b, time: key });
    }
  }
  return out;
}

function computeIntradayVwap(bars: Bar[], tf: "15m" | "1h" | "4h" | "1d"): { time: number; value: number }[] {
  if (tf === "1d") return [];
  let curDay = "";
  let pv = 0;
  let vol = 0;
  const out: { time: number; value: number }[] = [];
  for (const b of bars) {
    const day = new Date(b.time * 1000).toISOString().slice(0, 10);
    if (day !== curDay) {
      curDay = day;
      pv = 0;
      vol = 0;
    }
    const typical = (b.high + b.low + b.close) / 3;
    const w = b.volume > 0 ? b.volume : 1;
    pv += typical * w;
    vol += w;
    out.push({ time: b.time, value: round4(pv / vol) });
  }
  return out;
}

type YahooChartResponse = {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: (number | null)[];
          high?: (number | null)[];
          low?: (number | null)[];
          close?: (number | null)[];
          volume?: (number | null)[];
        }>;
      };
    }>;
  };
};

async function fetchYahooBars(symbol: string, tf: "15m" | "1h" | "4h" | "1d"): Promise<Bar[]> {
  const interval = tf === "1d" ? "1d" : tf === "15m" ? "15m" : "60m";
  const range = tf === "1d" ? "5y" : tf === "15m" ? "60d" : "730d";
  const ask = (r: string) => {
    const upstream = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
    upstream.searchParams.set("interval", interval);
    upstream.searchParams.set("range", r);
    upstream.searchParams.set("includePrePost", interval === "1d" ? "false" : "true");
    upstream.searchParams.set("events", "div,split");
    return fetch(upstream, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MoonWatch/1.0)", Accept: "application/json" },
    });
  };
  let res = await ask(range);
  for (const r of YAHOO_FALLBACK[range] ?? []) {
    if (res.status !== 422) break;
    res = await ask(r);
  }
  if (!res.ok) throw apiError(502, `Price feed unavailable for ${symbol}`);
  const json = (await res.json()) as YahooChartResponse;
  const result = json.chart?.result?.[0];
  const ts = result?.timestamp ?? [];
  const q = result?.indicators?.quote?.[0];
  if (!ts.length || !q) throw apiError(404, `No candles found for ${symbol}`);
  const raw: Bar[] = [];
  for (let i = 0; i < ts.length; i++) {
    const time = ts[i];
    const open = q.open?.[i];
    const high = q.high?.[i];
    const low = q.low?.[i];
    const close = q.close?.[i];
    const volume = q.volume?.[i] ?? 0;
    if (
      typeof time !== "number" ||
      typeof open !== "number" ||
      typeof high !== "number" ||
      typeof low !== "number" ||
      typeof close !== "number" ||
      !Number.isFinite(close) ||
      close <= 0
    ) {
      continue;
    }
    raw.push({ time, open: round4(open), high: round4(high), low: round4(low), close: round4(close), volume });
  }
  const bars = tf === "4h" ? aggregateBars(raw, 4 * 3600) : raw;
  if (bars.length < 30) throw apiError(404, `Not enough history for ${symbol}`);
  return bars;
}

async function fetchBinanceBars(symbol: string, tf: "15m" | "1h" | "4h" | "1d"): Promise<Bar[]> {
  const pair = symbol.endsWith("USDT") ? symbol : `${symbol}USDT`;
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${tf}&limit=500`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw apiError(res.status === 400 ? 404 : 502, `No crypto candles found for ${pair}`);
  const json = (await res.json()) as unknown;
  if (!Array.isArray(json) || json.length < 30) throw apiError(404, `Not enough crypto history for ${pair}`);
  const bars: Bar[] = [];
  for (const row of json) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const time = Math.floor(Number(row[0]) / 1000);
    const open = Number(row[1]);
    const high = Number(row[2]);
    const low = Number(row[3]);
    const close = Number(row[4]);
    const volume = Number(row[5]);
    if (!Number.isFinite(close) || close <= 0) continue;
    bars.push({ time, open: round4(open), high: round4(high), low: round4(low), close: round4(close), volume });
  }
  return bars;
}

export const Route = createFileRoute("/api/public/candles")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getCandles",
        public: true,
        input: z.object({
          symbol: z.string().trim().min(1).max(20),
          mode: z.enum(["stocks", "crypto"]),
          tf: z.enum(["15m", "1h", "4h", "1d"]),
          pivLen: z.number().int().min(2).max(5).optional(),
        }),
        output: CandlesOutputSchema,
        handler: async ({ input }) => {
          const rawSymbol = input.symbol.toUpperCase();
          if (!SYMBOL_RE.test(rawSymbol)) throw apiError(400, "Invalid ticker symbol");
          const symbol = input.mode === "crypto" && !rawSymbol.endsWith("USDT") ? `${rawSymbol}USDT` : rawSymbol;
          const pivLen = input.pivLen ?? 5;
          const allBars =
            input.mode === "crypto"
              ? await fetchBinanceBars(symbol, input.tf)
              : await fetchYahooBars(symbol, input.tf);
          const engine = bizTrendEngine(allBars, { ...defaultSettings, pivLen });
          if (!engine) throw apiError(404, `Not enough bars to analyze ${symbol}`);
          const stats = signalStats(allBars, engine.signals, pivLen);
          const allVwap = computeIntradayVwap(allBars, input.tf);
          // Slice the newest 160 bars for crisp mobile rendering while keeping full-history indicator math.
          const viewBars = allBars.slice(-160);
          const firstTime = viewBars[0]?.time ?? 0;
          const viewMid = engine.mid.filter((p) => p.time >= firstTime).map((p) => ({ time: p.time, value: round4(p.value), rising: p.rising }));
          const viewUpper = engine.upper.filter((p) => p.time >= firstTime).map((p) => ({ time: p.time, value: round4(p.value) }));
          const viewLower = engine.lower.filter((p) => p.time >= firstTime).map((p) => ({ time: p.time, value: round4(p.value) }));
          const viewVwap = allVwap.filter((p) => p.time >= firstTime);
          const viewSignals = engine.signals
            .filter((s) => s.time >= firstTime)
            .map((s) => ({
              time: s.time,
              price: round4(s.price),
              text: s.text,
              kind: s.kind,
              pos: s.pos ?? (s.kind === "down" ? "above" : "below"),
            }));
          const emptySide = { total: 0, wins: 0, losses: 0, open: 0, winRate: 0, avgMove: 0 };
          return {
            symbol,
            mode: input.mode,
            tf: input.tf,
            pivLen,
            feed: input.mode === "crypto" ? "Binance 24/7" : "Yahoo Finance",
            price: round4(engine.price),
            change: round4(engine.change),
            trend: engine.trend,
            buyLevel: round4(engine.buy),
            sellLevel: round4(engine.sell),
            midLast: round4(engine.midLast),
            vwapLast: viewVwap[viewVwap.length - 1]?.value ?? null,
            bars: viewBars,
            mid: viewMid,
            upper: viewUpper,
            lower: viewLower,
            vwap: viewVwap,
            signals: viewSignals,
            stats: {
              buy: stats.buy,
              buyDiv: stats.buyDiv ?? emptySide,
              sell: stats.sell,
              target: stats.target,
              lookahead: stats.lookahead,
            },
          };
        },
      }),
    ),
  },
});