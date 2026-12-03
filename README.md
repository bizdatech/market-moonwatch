# Remix of Indicator BizTrend

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://market-moonwatch.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/798a197f-bf91-4a52-8337-7f625c82105e).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Data source and features

- **Keyless data:** with no API keys the app loads free US stock/ETF candles (Yahoo chart data, pre/post-market included) through its own `/api/yahoo` server route. If Alpaca or Twelve Data keys are entered in Settings they are tried first and Yahoo is the last fallback. Keys stay in browser storage, never in the repo. 4H/3H/2H candles are built from hourly bars anchored at 4:00 AM ET.
- **Timeframes:** 15m, 1h, 2h, 3h, 4h, Daily. The chart opens on the latest ~150 candles.
- **VWAP:** session VWAP line on intraday timeframes (resets each US trading day).
- **Signal watchlist** (left panel, editable, stored in this browser): latest Daily and 4H trend and signal per ticker, plus a confirmation badge.
- **Confirmation badge (x/3):** Daily and 4H trends both up, 1h Smart Money In or Bottom Buy within the last 10 bars, and price above or reclaimed session VWAP.

## Biz x Trend engine

The chart indicator lives in `src/engine/bizTrendEngine.ts`. It is a TypeScript port of the Biz x Trend Pine script used on TradingView. `defaultSettings.apiKey` is an empty string; provider keys stay in device storage and must not be committed.

What the engine computes from OHLCV bars:

- TREND mid (EMA-of-EMA, length 30) with ATR bands, plus the older breakout buy/sell channel (EMA-of-EMA 26 ± 1.75 × ATR)
- Institutional volume labels: SMART MONEY IN / SMART MONEY OUT
- Pivot reversal labels: BOTTOM BUY / TOP SELL. These are drawn on the pivot bar but only known about 5 bars later
- Breakout and retest markers, trend-flip labels, optional Fibonacci on the latest confirmed swing
- A 10-factor AlphaX-style bull/bear score, squeeze/ADX/RSI/relative volume, and a dashboard verdict

The offline Python port of the same logic, plus a written spec, lives beside the app (see Companion tools). Do not treat a fresh Base Building as a live entry until it is confirmed.

## Companion tools

These are reference copies for offline signal work. They are not part of the Vite app build.

- `docs/biz-x-trend-logic.md` — signal-logic spec taken from the Pine script (v1.5)
- `tools/biztrend-python/` — Python port (`biztrend.py`, `scan.py`, `washout_scan.py`, CSV helpers) and BizTrend v2 draft notes. Generate bar caches locally; raw data folders and large CSVs are not in this repo

`run.ts` from the local moonwatch CLI was not added. It hardcodes `/workspace` paths and imports a standalone engine entry, so putting it at the repo root (or wiring it into `src/`) could confuse or break the Vite app. The Python tools are the supported offline runner.

## TODO (engine and trading gaps)

- VWAP-reclaim second-try logic
- Washout 1h Smart Money In/Base Building rarely printing near lows
- 2x ETF chase/stop on the traded symbol, not the underlying
- Daily/4H multi-timeframe confirmation helper
- TV-vs-port verification
- Treat fresh Base Building as unconfirmed for ~5 bars
- Cash-allocation / deep-bid placement
