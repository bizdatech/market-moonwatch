import { createFileRoute } from "@tanstack/react-router";

// Keyless market-data proxy. Yahoo's chart endpoint sends no CORS headers, so the browser
// calls this same-origin route and the server fetches Yahoo. No API key is needed or stored.
const INTERVALS = new Set(["1d", "60m", "15m"]);
const RANGES = new Set(["60d", "730d", "5y"]);
// Newly listed tickers (e.g. recent ETFs) make Yahoo answer 422 for long intraday ranges, so retry shorter ones.
const FALLBACK: Record<string, string[]> = { "730d": ["365d", "180d", "90d", "60d"], "5y": ["2y", "1y", "6mo"], "60d": ["30d", "10d"] };
const SYMBOL = /^[A-Z0-9][A-Z0-9.\-]{0,11}$/;

export const Route = createFileRoute("/api/yahoo")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const url = new URL(request.url);
        const symbol = (url.searchParams.get("symbol") ?? "").toUpperCase();
        const interval = url.searchParams.get("interval") ?? "";
        const range = url.searchParams.get("range") ?? "";
        if (!SYMBOL.test(symbol) || !INTERVALS.has(interval) || !RANGES.has(range))
          return Response.json({ error: "Bad symbol, interval or range" }, { status: 400 });
        const ask = (r: string) => {
          const upstream = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
          upstream.searchParams.set("interval", interval);
          upstream.searchParams.set("range", r);
          upstream.searchParams.set("includePrePost", interval === "1d" ? "false" : "true");
          upstream.searchParams.set("events", "div,split");
          return fetch(upstream, { headers: { "User-Agent": "Mozilla/5.0 (compatible; MoonWatch/1.0)", Accept: "application/json" } });
        };
        try {
          let res = await ask(range);
          for (const r of FALLBACK[range] ?? []) {
            if (res.status !== 422) break;
            res = await ask(r);
          }
          const body = await res.text();
          return new Response(body, {
            status: res.status,
            headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=20" },
          });
        } catch (e) {
          return Response.json({ error: e instanceof Error ? e.message : "Upstream request failed" }, { status: 502 });
        }
      },
    },
  },
});
