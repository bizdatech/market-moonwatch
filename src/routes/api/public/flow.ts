import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { FLOW_SECTORS, FLOW_SYMBOLS } from "@/lib/flowUniverse";

const BATCH = 20;
type Spark = {
  symbol?: string;
  timestamp?: number[];
  close?: (number | null)[];
  previousClose?: number;
  chartPreviousClose?: number;
};

const FlowRowSchema = z.object({
  s: z.string(),
  sector: z.string(),
  prev: z.number(),
  t: z.array(z.number()),
  c: z.array(z.number().nullable()),
});

const CryptoPulseSchema = z.object({
  symbol: z.string(),
  price: z.number(),
  pct: z.number(),
  spark: z.array(z.number()),
});

const FlowOutputSchema = z.object({
  at: z.number(),
  rows: z.array(FlowRowSchema),
  crypto: z.array(CryptoPulseSchema),
});

const SYMBOL_TO_SECTOR = new Map<string, string>(
  FLOW_SECTORS.flatMap((sec) => sec.symbols.map((sym) => [sym, sec.name] as const)),
);

async function fetchCryptoPulse(pair: string): Promise<{ symbol: string; price: number; pct: number; spark: number[] } | null> {
  try {
    const res = await fetch(
      `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=5m&limit=288`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    if (!Array.isArray(json) || json.length < 2) return null;
    const closes = json
      .map((r) => (Array.isArray(r) ? Number(r[4]) : NaN))
      .filter((x) => Number.isFinite(x) && x > 0);
    const first = closes[0];
    const last = closes[closes.length - 1];
    if (first === undefined || last === undefined) return null;
    const step = Math.max(1, Math.floor(closes.length / 24));
    const spark = closes.filter((_, idx) => idx % step === 0 || idx === closes.length - 1);
    return {
      symbol: pair.replace(/USDT$/, ""),
      price: Math.round(last * 100) / 100,
      pct: Math.round(((last - first) / first) * 10000) / 100,
      spark,
    };
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/public/flow")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getPriceFlow",
        public: true,
        output: FlowOutputSchema,
        handler: async () => {
          const batches: string[][] = [];
          for (let i = 0; i < FLOW_SYMBOLS.length; i += BATCH) batches.push(FLOW_SYMBOLS.slice(i, i + BATCH));
          const [results, btc, eth] = await Promise.all([
            Promise.allSettled(
              batches.map(async (symbols) => {
                const url = `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${symbols.join(",")}&range=1d&interval=5m`;
                const res = await fetch(url, {
                  headers: { "User-Agent": "Mozilla/5.0 (compatible; MoonWatch/1.0)", Accept: "application/json" },
                });
                if (!res.ok) throw new Error(`Yahoo returned ${res.status}`);
                return (await res.json()) as Record<string, Spark>;
              }),
            ),
            fetchCryptoPulse("BTCUSDT"),
            fetchCryptoPulse("ETHUSDT"),
          ]);
          const rows: { s: string; sector: string; prev: number; t: number[]; c: (number | null)[] }[] = [];
          for (const r of results) {
            if (r.status !== "fulfilled") continue;
            for (const [symbol, v] of Object.entries(r.value)) {
              const prev = v?.previousClose ?? v?.chartPreviousClose;
              const sector = SYMBOL_TO_SECTOR.get(symbol);
              if (!sector || !v || !Array.isArray(v.timestamp) || !Array.isArray(v.close) || typeof prev !== "number") {
                continue;
              }
              rows.push({
                s: symbol,
                sector,
                prev,
                t: v.timestamp,
                c: v.close.map((x) => (typeof x === "number" ? Math.round(x * 10000) / 10000 : null)),
              });
            }
          }
          if (!rows.length) throw apiError(502, "Price feed unavailable");
          const crypto = [btc, eth].filter((x): x is NonNullable<typeof x> => x !== null);
          return { at: Date.now(), rows, crypto };
        },
      }),
    ),
  },
});