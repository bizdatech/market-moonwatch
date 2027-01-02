# Price Flow board
- [x] Option A: unlisted price/% tags, eight-and-eight movers, smooth full-width selection and animated navigation; desktop/phone verified with controlled data.
- [x] Stage 1: FLOW tab with animated US industry price paths, mover cards, stock detail, BTC/ETH strip (Yahoo + Binance).
- [x] Stage 2: 144 stocks (12 per industry), name tags on highlighted paths, pick any line by pointing at it, Today / Last hour / Last 15 min windows.
- [x] Stage 3: dollar prices on mover cards/lines and on-demand Moomoo capital distribution, option volumes, and nearest-expiry OI concentrations in Flow detail and Signal Win Rate.
- [ ] Verify actual connected Moomoo data and permissions with the owner's signed-in browser; no Moomoo session is available for agent testing.

# Gemini risk drawer
- [x] Replace the right drawer with an in-place left watchlist switch without changing analysis or indicators.
- [x] Verify the left panel, watchlist return, and unobstructed chart on desktop and phone using controlled market data; no page errors.
- [x] Add secure, on-demand Gemini analysis and bounded fallback.
- [x] Add chart drawer and follow-up questions without changing indicators.
- [x] Test model routing and verify desktop/mobile drawer, real-data request and provider rejection; save changes.
- [x] Switch to approved Gemini 3.5 Flash-Lite / Flash; verified a real AXTI analysis through the drawer with no page errors.

# Chart navigation fixes
- [x] Center the latest candles on symbol/timeframe changes and reset price scaling.
- [x] Prevent previous-symbol data from being displayed while loading.
- [x] Separate stock and crypto pages and their favorites/signals.
- [x] Run focused tests and verify chart switching; save changes.

# Market provider fallback
- [x] Yahoo-first stocks, scans and ETF comparisons; keyed backup/live/MTF tests pass and browser page switching keeps TD at zero with controlled data.

# Native app (expo/)
- [x] Restore native Chart, Markets and Flow screens sharing the web feeds; verified in Quick view with live data.
- [ ] Owner to test an installed Android build on a real phone.
