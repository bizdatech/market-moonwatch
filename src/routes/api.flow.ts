import { createFileRoute } from "@tanstack/react-router";
import { FLOW_SYMBOLS } from "@/lib/flowUniverse";

// Keyless Price Flow feed: one same-origin call returns today's 5-minute price path for the fixed
// US universe. Yahoo's spark endpoint takes at most 20 symbols, so the server batches. No key is used or stored.
const BATCH = 20;
type Spark = { symbol?: string; timestamp?: number[]; close?: (number | null)[]; previousClose?: number; chartPreviousClose?: number };

export const Route = createFileRoute("/api/flow")({
  server: {
    handlers: {
      GET: async () => {
        const batches: string[][] = [];
        for (let i = 0; i < FLOW_SYMBOLS.length; i += BATCH) batches.push(FLOW_SYMBOLS.slice(i, i + BATCH));
        const results = await Promise.allSettled(
          batches.map(async (symbols) => {
            const url = `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${symbols.join(",")}&range=1d&interval=5m`;
            const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; MoonWatch/1.0)", Accept: "application/json" } });
            if (!res.ok) throw new Error(`Yahoo returned ${res.status}`);
            return (await res.json()) as Record<string, Spark>;
          }),
        );
        const rows: { s: string; prev: number; t: number[]; c: (number | null)[] }[] = [];
        for (const r of results) {
          if (r.status !== "fulfilled") continue;
          for (const [symbol, v] of Object.entries(r.value)) {
            const prev = v?.previousClose ?? v?.chartPreviousClose;
            if (!v || !Array.isArray(v.timestamp) || !Array.isArray(v.close) || typeof prev !== "number") continue;
            rows.push({ s: symbol, prev, t: v.timestamp, c: v.close.map((x) => (typeof x === "number" ? Math.round(x * 10000) / 10000 : null)) });
          }
        }
        if (!rows.length) return Response.json({ error: "Price feed unavailable" }, { status: 502 });
        return Response.json({ at: Date.now(), rows }, { headers: { "Cache-Control": "public, max-age=30" } });
      },
    },
  },
});
