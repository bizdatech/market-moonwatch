# biztrend: Biz x Trend signals offline (Python port)

This copy lives at `tools/biztrend-python/` in the market-moonwatch repo.
The signal-logic spec is at `docs/biz-x-trend-logic.md`.
Bar caches (`data/`, `raw/`, `signals/`) are not included here; generate them locally with the scripts below.

Port: `biztrend.py`. The script never calls MCP. A routine run fetches
bars through the moomoo MCP connector, saves the raw output, converts it to CSV, and then runs the script.

## Files
- `biztrend.py`: the port. It reads `data/<SYMBOL>_<TF>.csv` and writes `signals/<file>_signals.csv`, plus a text or JSON summary.
- `mcp_to_csv.py`: turns saved `quote_history_kline` outputs into one CSV. It merges/appends into an existing CSV and converts moomoo's bar-END time_key to bar START.
- `resample.py`: 15m to 4h/1h in TradingView bins (regular 09:30/13:30; `--extended` gives 04/08/12/16 ET).
- `merge_csv.py`: fills gaps in a moomoo CSV from a fallback CSV (Yahoo). The moomoo bars win.
- `fetch_yahoo.py`: free, keyless fallback (unofficial). Writes to `data/yahoo/`. Extended-hours bars come with **volume 0**.
- `data/`: cached bars. `US.AXTI_15m_ext.csv` (extended, moomoo Nov 10+, Yahoo before), `US.AXTI_4h_ext.csv`, `US.AXTI_1d.csv`,
  plus regular-hours `US.AXTI_15m.csv` / `US.AXTI_4h.csv`. `raw/` keeps the MCP outputs they came from.

## How a routine run would call it (15m, matches Deon's TradingView = extended hours)
1. Fetch today's bars with MCP `user-MOMOO MCP-xai` → `quote_history_kline`, with `write_to_file: true`:
   `{"symbol":"US.AXTI","ktype":7,"start":"<today ET yyyy-MM-dd>","end":"<tomorrow>","extended_time":1,"num":370}`
   - `end` acts as exclusive: start=end returns nothing. Use start = day, end = day + 1.
   - The connector gateway cuts replies at about 20 KB, roughly 60 bars, and keeps the earliest bars.
     So fetch **one day per call** for 15m extended-hours (04:00–19:00 ≈ 60 bars). For regular hours you can fetch 2 days per call (start = d, end = d + 2).
2. `python3 mcp_to_csv.py data/US.AXTI_15m_ext.csv <saved_file> --extended`. This appends and dedupes, and newer data wins.
3. `python3 biztrend.py US.AXTI 15m_ext` gives a human-readable summary. Add `--json` for the routine to parse.
   A still-forming last bar is dropped automatically, so only close-confirmed signals are reported. `--keep-live` keeps it.
   To list every label on one day: `--date 2026-11-27`.
4. For 4H: `python3 resample.py data/US.AXTI_15m_ext.csv /tmp/4h.csv 4h --extended && python3 merge_csv.py /tmp/4h.csv data/yahoo/US.AXTI_4h_ext.csv data/US.AXTI_4h_ext.csv`,
   then `python3 biztrend.py US.AXTI 4h_ext`.
   For Daily: fetch `ktype 2` (about 60 days per call), run `mcp_to_csv.py data/US.AXTI_1d.csv <file>`, then `biztrend.py US.AXTI 1d`.
5. A new symbol needs warm-up: at least 400 bars, ideally 600 or more. Seed it once with `fetch_yahoo.py SYM 15m --prepost` and `merge_csv.py`,
   or with ~10 single-day moomoo calls.

JSON keys: `close`, `trend_line`, `trend_rising`, `buy_level`, `sell_level`, `band_upper/lower`, `bullCF/bearCF`, `bullConf/bearConf`,
`last.<signal>` → {time, close, bars_ago}, and `on_last_bar` (labels on the newest closed bar).

Signal columns in `signals/*.csv`:
- `TREND_buy_arrow`, `TREND_sell_arrow`
- `smart_money_in`, `smart_money_out`
- `base_building_confirmed` (on the bar it becomes known) and `base_building_drawn` (on the low bar, as TradingView draws it); the same pair for Topping
- `breakout_up/down`, `retest_up/down`, `uptrend_label/downtrend_label`
- `alphax_long/short`, `alphax_long_warn/short_warn` (orange)
- context: `trend_line`, bands, `buy_level`, `sell_level`, `bullCF`, `bearCF`, `bullConf`, `bearConf`, `trendDir`, RSI/ADX/ATR, EMAs

**Act only on `_confirmed` columns live.** `_drawn` is hindsight: it sits 5 bars earlier than when the label is known.
