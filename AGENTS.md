<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Trading workspace architecture
- Keep AI analysis inside the left watchlist pane with an in-place switch and no modal backdrop, so chart interaction and the price scale remain available.
- Risk analysis uses the user's Google key only inside server handlers, with validated chart snapshots and on-demand requests; it must not change chart settings or imply validated future returns.
- Gemini auto mode tries Flash-Lite then Flash only on quota/unavailability responses; manual selection never cascades, keeping requests bounded. Public analysis has a best-effort per-instance hourly cap; Google project quotas are the deployment-wide ceiling.
- Keep provider fetching in `src/services/marketData.ts`, invoked by initial load, ticker/timeframe changes, Refresh, MTF Load, and the user-selected live interval; live polling pauses in hidden tabs and closed sessions.
- Keep placeholder indicator structures in `src/engine/bizTrendEngine.ts` so the exact math specification can replace scaffolding without changing the chart UI.
- Draw custom overlays through chart time/price coordinates on a canvas, with semantic CSS tokens normalized to RGB for lightweight-charts v4 compatibility.
- User-provided provider keys and chart settings stay in device storage as explicitly requested; never include keys in logs or source.

- Keep live scheduling in `src/lib/liveRefresh.ts` and update chart series without recreating charts on data refresh so zoom/pan survives.
- Split comparison charts share the toolbar timeframe but load only on open/symbol/timeframe change or their own manual refresh, so ETF requests never follow the main live timer.

- Separate `stocks` and `crypto` asset modes in `fetchHybrid`: `stocks` mode routes only to Alpaca, Twelve Data, and Yahoo (auto-falling back on 401 across providers to Yahoo without hitting Twelve Data during live polls), while `crypto` mode routes explicitly to Binance Spot/Futures (`*USDT`).
- Stock and ETF candles use Yahoo first; regular-stock backups are Alpaca then Twelve Data, while paired-ETF backups are Twelve Data then Alpaca to avoid thin IEX prints. Keep fallback decisions and provider labels in fetchHybrid.
- Keep Twelve Data quota as a clearly labelled device/origin request estimate with UTC-day rollover, not an account-wide usage claim; never store keys in quota records.
- Keep favorites ordered in device storage and derive eight quick slots plus an overflow drawer, so existing saved symbols are not discarded.
- Request deeper history through the provider service, paginate within provider caps, and aggregate unsupported 3H candles from real 1H OHLCV without fabricating missing sessions.
- Coalesce overlay draws on data, visible-range, resize and drag events with capped pixel density; idle/offscreen charts must not run continuous drawing loops.
- Main live refresh never requests Twelve Data and excludes leveraged ETFs; explicit refresh can use provider fallback to preserve daily quota.

- Share the trading UI in TradingWorkspace with route-owned asset mode: / is stocks and /crypto is crypto, with separate device watchlists to prevent cross-market mixing.
- Associate loaded bars with their symbol/timeframe key; reset both chart axes only when that identity changes, and preserve the time anchor on same-view history refreshes to avoid stale prices and viewport jumps.
- Keep floating pointer prices in TradingChart using candle coordinateToPrice and direct DOM updates; this preserves magnet crosshairs and avoids workspace rerenders during mouse/touch movement.
- Select brief levels only via `pickLevel` (`src/lib/stockBrief.ts`, `LEVEL_WINDOW_ATR`) so stale far levels never drive entries or invalidation.
- Price Flow lives at /flow as its own board (`src/components/flow`, maths in `src/lib/priceFlow.ts`, fixed universe in `src/lib/flowUniverse.ts`, batched keyless feed in `/api/flow`); it is price-only, so never label it with options or positioning terms until a provider supplies that data.

- Keep Moomoo read-only calls behind the existing `/moomoo` HttpOnly session, returning only normalized readings with private no-store caching; use on-demand reads capped at 40 nearest-expiry option contracts, never chart polling, because credentials and quota must stay isolated.

## Native mobile app (`expo/`)
- Keep the Expo mobile app under `expo/` talking only to typed public operations under `src/routes/api/public/` (`candles`, `quotes`, `flow`, `version`) via generated `expo/lib/api.gen.ts`, so mobile shares the web backend and BizTrend engine without altering existing website routes or behaviour.
