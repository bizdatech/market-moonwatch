import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers } from "@/lib/api-route";

const SYMBOL_RE = /^[A-Z0-9][A-Z0-9.\-]{0,19}$/;

const QuoteSchema = z.object({
  symbol: z.string(),
  price: z.number(),
  pct: z.number(),
  spark: z.array(z.number()),
});

type Spark = {
  close?: (number | null)[];
  previousClose?: number;
  chartPreviousClose?: number;
};

export const Route = createFileRoute("/api/public/quotes")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getWatchlistQuotes",
        public: true,
        input: z.object({
          mode: z.enum(["stocks", "crypto"]),
          symbols: z.array(z.string().trim().min(1).max(20)).min(1).max(24),
        }),
        output: z.object({
          at: z.number(),
          quotes: z.array(QuoteSchema),
        }),
        handler: async ({ input }) => {
          const clean = [...new Set(input.symbols.map((s) => s.toUpperCase()).filter((s) => SYMBOL_RE.test(s)))];
          if (!clean.length) throw apiError(400, "No valid symbols provided");
          if (input.mode === "crypto") {
            const pairs = clean.map((s) => (s.endsWith("USDT") ? s : `${s}USDT`));
            const results = await Promise.allSettled(
              pairs.map(async (pair) => {
                const res = await fetch(
                  `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=1h&limit=24`,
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
                return {
                  symbol: pair,
                  price: Math.round(last * 10000) / 10000,
                  pct: Math.round(((last - first) / first) * 10000) / 100,
                  spark: closes.map((x) => Math.round(x * 10000) / 10000),
                };
              }),
            );
            const quotes = results
              .filter((r): r is PromiseFulfilledResult<NonNullable<{ symbol: string; price: number; pct: number; spark: number[] }>> =>
                r.status === "fulfilled" && r.value !== null,
              )
              .map((r) => r.value);
            return { at: Date.now(), quotes };
          }
          const chunks: string[][] = [];
          for (let i = 0; i < clean.length; i += 20) chunks.push(clean.slice(i, i + 20));
          const results = await Promise.allSettled(
            chunks.map(async (group) => {
              const url = `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${group.join(",")}&range=1d&interval=15m`;
              const res = await fetch(url, {
                headers: { "User-Agent": "Mozilla/5.0 (compatible; MoonWatch/1.0)", Accept: "application/json" },
              });
              if (!res.ok) throw new Error(`Yahoo returned ${res.status}`);
              return (await res.json()) as Record<string, Spark>;
            }),
          );
          const quotes: { symbol: string; price: number; pct: number; spark: number[] }[] = [];
          for (const r of results) {
            if (r.status !== "fulfilled") continue;
            for (const [symbol, v] of Object.entries(r.value)) {
              const closes = (v?.close ?? []).filter((x): x is number => typeof x === "number" && Number.isFinite(x) && x > 0);
              const last = closes[closes.length - 1];
              const prev = v?.previousClose ?? v?.chartPreviousClose ?? closes[0];
              if (last === undefined || typeof prev !== "number" || prev <= 0) continue;
              quotes.push({
                symbol,
                price: Math.round(last * 10000) / 10000,
                pct: Math.round(((last - prev) / prev) * 10000) / 100,
                spark: closes.slice(-20).map((x) => Math.round(x * 10000) / 10000),
              });
            }
          }
          return { at: Date.now(), quotes };
        },
      }),
    ),
  },
});