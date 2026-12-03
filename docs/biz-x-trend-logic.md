# Biz x Trend v1.5: signal logic spec (from `biz-x-trend.pine`, 1263 lines, Pine v6)

Read from the saved script on 2026-11-28 (MYT). Nothing in TradingView was changed.
Python port: `/workspace/trading/biztrend/biztrend.py` (default inputs, per-bar columns).

## 0. Where the Bottom Buy / Top Sell signals come from

The script has no label literally called "Bottom Buy" or "Top Sell". Its text labels are Smart Money In, Smart Money Out, Base Building and Topping (lines 249–260). In the web app these are shown in English only.
Deon's "buy-bottom / sell-top" names map onto three different outputs:

| What you see on the chart | Pine name / line | Colour (defaults) | What it actually means |
|---|---|---|---|
| ▲ arrow below the bar | `plotshape(buySig, "TREND Up")` L228 | **red** (Asian colours: red = up) | **TREND buy arrow** ("Last old buy arrow" in the bottom-right table). A **breakout** buy: close goes above the signal channel top while the TREND line has turned up. It fires *after* the bounce, not at the low. |
| ▼ arrow above the bar | `plotshape(sellSig, "TREND Down")` L229 | **green** | **TREND sell arrow** ("Last old sell arrow"). A breakdown: close crosses under the channel bottom while the line is not rising. |
| small ▲ triangle | `plotshape(bullSignal and not warnBull, "AlphaX Long Signal")` L1010 | **lime** (#c8e624 / #9ab81c / #d4f03a by grade) | AlphaX confluence **long** (≥4 of 10 factors + filters). |
| small ▼ triangle | `"AlphaX Short Signal"` L1014 | **red** (#ff1744 / #d50032 / #ff5252) | AlphaX confluence **short**. |
| ▲/▼ triangle in **orange** | `warnBull` / `warnBear` L1260–1263 | #ff9800 | Same AlphaX signal, but a long fires within 1 ATR **below** an unbroken resistance box (or a short within 1 ATR **above** a support box). It's a warning, not a better signal. |
| Base Building (red text) | `botSig` L242/L258 | red | Real **bottom** label: a 5/5 pivot low that pokes **below** the signal channel. Drawn on the low bar, but only known **5 bars later**. |
| Topping (aqua text) | `topSig` L241/L255 | aqua | Real **top** label: a 5/5 pivot high **above** the channel. Also known 5 bars later. |

Older bot logs and the `read-tradingview-signals` skill call a "green ▲" Bottom Buy and a "red ▼" Top Sell. Those colours match the
**AlphaX triangles** (lime ▲ / red ▼). The table's "last buy/sell arrow" is the **TREND arrows**, which have the opposite
colours (red ▲ / green ▼). The label closest in meaning to "buy bottom" is **Base Building**. Closest to "sell top" is **Topping**.
Both are hindsight labels that appear 5 bars late (see §9).

Suggested working definition for routines:
- **buy-bottom** = Base Building confirmed (5 bars after the low), plus a closed bar that holds above that low with Smart Money In or a TREND buy arrow.
- **sell-top** = Topping confirmed, or Smart Money Out / TREND sell arrow after a run.

## 1. Default inputs used by the port

TREND: centre = **EMA of EMA**, len **30**; bands = **ATR(14) × 1.5**; Asian colours on.
Old arrows: mode **Breakout (v9)**; signal channel = EMA-of-EMA **26** ± **1.75 × ATR(14)**; sigLevel **1.0**; trendFilter **on**;
buyOnFlip **on**; sellOnFlip **off**.
Text labels: volLen **20**; volMult **2.0**; pivLen **5**; labelGap **1**.
Mixture: ctMode **Off**; minConfShow **0**; confirmedOnly **off**; useFixes **off** (so RSI divergence is always false); warnOn **on**; warnATR **1.0**.
AlphaX:
- S/R: swing **7**, merge **1.2 ATR**, max **6** zones, age **250** bars, min touches **2**.
- Breakouts: vol confirm **on**, ×**1.4**, cooldown **10**, retest window **12**.
- Trend structure: swing **12**, label cooldown **18**.
- RSI **14**, ADX **14**/threshold **22**, vol MA **20**, BB **20×2**, KC **20×1.5**, EMAs **21/50/200**.
- Min confluence **4**, stretch **2.0 / 4.0 ATR**, signal cooldown **12**.
- Fib (display only): min leg **2 ATR**. MTF rows: 15 / 60 / 240 / D.

## 2. TREND line and bands (L175–198)

- `mid = EMA(EMA(close,30),30)`. `rising = mid > mid[1]`. Red when rising, green when falling.
- `atrV = ATR(14)` (RMA of true range). `off = 1.5·atrV`. `upper = mid + off`, `lower = mid − off`. These are the purple dotted bands.

## 3. Signal channel and TREND arrows (L200–229)

- `aMid = EMA(EMA(close,26),26)`, `aOff = 1.75·atrV`, `aUpper/aLower = aMid ± aOff`. Hidden unless "Draw the old signal channel" is on.
- `buyLvl = aMid + aOff·1.0` ("TREND buy level" in the table). `sellLvl = aMid − aOff·1.0` ("TREND sell level").
- `buyState = close > buyLvl and rising`. `buyFlip = buyState and not buyState[1]`.
- `sellState = close < sellLvl and not rising`. `sellCross = crossunder(close, sellLvl)`.
- Defaults: **buy arrow = buyFlip**, which also fires on the bar the line turns up while price is already above buyLvl.
  **Sell arrow = sellCross and not rising.**
- "Pullback to line (test)" mode (off by default): buy = `crossover(close, mid) and rising`; sell = `crossunder(close, mid) and not rising`.

## 4. Smart Money In / Smart Money Out (L232–254)

- `volAvg = SMA(volume,20)`, `rng = high − low`.
- Smart Money In (inst in): `volume > 2·volAvg` **and** green candle **and** `(close − low)/rng > 0.7` (close in the top 30%).
- Smart Money Out (inst out): `volume > 2·volAvg` **and** red candle **and** `(high − close)/rng > 0.7`.
- Labelled on the same bar. With labelGap = 1, every qualifying bar gets one.
- Session matters: with extended hours on, the 20-bar average includes thin pre-market bars, so 2× is easier to hit at the open.

## 5. Base Building / Topping (L239–260)

- `pL = pivotlow(low,5,5)`: the low 5 bars back is ≤ the 5 bars before it and **<** the 5 bars after it.
  TradingView ties: left side non-strict, right side strict.
- Base Building if `pL` exists **and** `low[5] < aLower[5]`: the pivot low is under the signal channel bottom at that bar.
- Topping if `pivothigh(high,5,5)` exists **and** `high[5] > aUpper[5]`.
- The label is **drawn at `bar_index − 5`** (on the extreme bar) but is created on the 5th bar after it.

## 6. AlphaX S/R zones, breakouts, retests (L446–645)

- Zones come from `pivothigh/pivotlow(…,7,7)` (known 7 bars late; the box is drawn from the pivot bar).
  A new pivot within `1.2·ATR14` of an active zone merges into it: the level is averaged and touches go up by 1.
  A pivot low marks the zone as support.
  Otherwise a new zone is created (±0.25·ATR thick). When there are already 6 zones, the oldest is dropped. Zones older than 250 bars are removed.
- A zone is **confirmed** when it has ≥2 touches. "At support / resistance" = the bar overlaps a confirmed, unbroken zone.
- **BREAKOUT ▲** fires when all of these hold:
  - the zone is confirmed resistance;
  - `close > upper + 0.15·ATR` and `close[1] ≤ upper`;
  - volume > its 20-SMA;
  - body > 40% of the bar's range;
  - not RSI>70, unless ADX is strong bull;
  - ≥10 bars since the last breakout.

  The zone then flips to support. **BREAKOUT ▼** is the mirror. The label reads "⚠ STRETCHED" if
  |close − EMA21| > 2 ATR or |EMA21 − EMA200| > 4 ATR.
- **RETEST ▲** fires 2–12 bars after a break when all of these hold: low inside the flipped zone, close > level, green candle. Once per zone. RETEST ▼ is the mirror.

## 7. Trend structure UPTREND / DOWNTREND (L647–712)

- Swings come from `pivothigh/pivotlow(…,12,12)`. Up = last swing high > previous **and** last swing low > previous. Down = the mirror.
- The label prints on the **current** bar when the direction changes, with ≥18 bars between labels. Lag is ≥12 bars, but the label isn't backdated.
  `trendDir` persists. The trend lines are redrawn.

## 8. AlphaX confluence signals and warn colour (L774–1016)

- **bullCF** (0–10): one point each for
  1. at support
  2. breakout ▲
  3. retest ▲
  4. trendDir = 1 or HH+HL
  5. momentum (≥2 of: RSI-EMA5 rising over 2 bars with RSI>40, MACD>signal, MACD hist rising, stoch K>D with K<80)
  6. bull engulf or bull pin bar (RSI divergence too, but it's off)
  7. volume > avg on a green bar
  8. EMA21>50>200, or close>EMA200 with EMA21>EMA50
  9. ADX>22 with DI+>DI−
  10. squeeze momentum up (fired, or off)

  bearCF is the mirror.
- **Confidence %**: weighted sum minus penalties, clamped 0–100 (exact weights are in L808–863 and the port). Grades: A+ ≥70, A ≥55, B ≥40, C ≥25, else D.
  With useFixes off, the bear stretch penalty is only `−6 if dist > 3 ATR`.
- **Long triangle** needs all of:
  - bullCF ≥ 4
  - ≥12 bars since the last AlphaX signal (either side)
  - green bar
  - ADX>22 **or** squeeze just fired
  - body/range > 0.35
  - not (breakout ▲ while RSI>70)
  - not |close−EMA21| > 3.5 ATR
  - structure (at support, breakout, retest or trendDir = 1)
  - confidence ≥ minConfShow (0)
  - the counter-trend filter is off by default

  Short is the mirror. If both fire, the higher CF wins; on a tie, neither fires.
- **Warn (orange)**: a long while an unbroken resistance zone has `lower ≤ close + 1·ATR` and `upper > close`.
  A short while an unbroken support zone has `upper ≥ close − 1·ATR` and `lower < close`.
  The plain triangle is replaced by an orange one.

## 9. Repainting and lag

There's no `lookahead_on`, no negative `offset` and no future-bar reference. On a **closed** bar, history is fixed, with these exceptions and caveats:

| Element | Behaviour |
|---|---|
| TREND line, bands, TREND arrows, Smart Money In/Out, BREAKOUT/RETEST, AlphaX triangles | Computed on bar close in history. **On the live bar they update every tick**, so an arrow, label or triangle can appear and then vanish before the bar closes (confirmedOnly is off by default). Only trust them after the bar closes. Smart Money In/Out tends to show up late in the bar, because volume builds through it. |
| **Base Building / Topping** | **Backdated.** Confirmed 5 bars after the extreme and drawn back on the extreme bar. In hindsight it looks like it called the exact low. Live, you only see it 5 bars later: **75 min on 15m, 5 bars ≈ 1–1.5 sessions on 4H, 5 sessions on Daily**. It can also flash and vanish on the 5th bar if that bar trades through the candidate low. This matches signal-log notes of Base Building "vanishing" on the forming candle. |
| S/R boxes | Pivot(7,7): a box appears 7 bars late, drawn from the pivot bar. Breakouts and retests aren't backdated, but they depend on zones that only exist after that delay. |
| UPTREND / DOWNTREND | Pivot(12,12): at least 12 bars late, printed on the current bar (not backdated). |
| Dashboard, TREND table, Fib | `barstate.islast` only, so they show just the current state, with no history. Fib anchors move. The table's "Last old buy/sell arrow" includes the live bar. |
| MTF rows (request.security 15/60/240/D) | `lookahead` off, so there's no future leak. The row shows the **live, unfinished** higher-timeframe candle and changes until it closes. Display only, not used by any signal. |
| Data/session | Every value depends on the bars you feed it. Deon's chart has **extended hours on** (bars from 04:00 ET). Regular-only data gives different arrows and labels (§10). History start and feed also shift knife-edge turns of the TREND line by ±1 bar. |

## 10. Validation of the Python port against TradingView facts (AXTI)

Data:
- 15m: moomoo extended-hours bars (Nov 10–27), with Yahoo extended bars for warm-up from Sep 3.
- 4H: built from those 15m bars in TradingView bins (04/08/12/16 ET), with Yahoo 60m-binned history.
- 1D: moomoo and Yahoo daily.

| Known TradingView fact | Port result |
|---|---|
| 15m: last old **sell** arrow 2026-11-24 @ 35.02 | TREND sell arrow 11-24 **09:30 ET** bar, close 35.005 (same bar; feed differs by 1–2¢). |
| 15m: last old **buy** arrow 2026-11-25 @ 32.55 | moomoo's 14:00 ET bar closed at exactly **32.55**. The port fires one bar later (14:15, 32.945). The TREND line moved only −0.0006 from 13:45 to 14:00, so it's a knife edge: TradingView's line ticked up at 14:00. Expect ±1 bar on line-turn arrows. |
| 15m table at ~18:25 ET Nov 25: price 32, buy 31.49, line 30.65 rising, sell 29.94 | Port at 18:15: price 32.05, buy 31.61, line 30.78 rising, sell 30.10. Same picture, about 0.1–0.15 higher. Most likely cause: moomoo/Yahoo bars stop at 19:00 ET and the gateway truncates ~60 bars/day, so the 19:00–20:00 post-market bars TradingView has are missing. |
| 15m Nov 25: no Bottom Buy at the 27.6–27.8 low, only Base Building / Smart Money Out | **Matches.** Base Building drawn on the 09:30 bar (L 27.70) and the 11:15 bar (L 27.61), each known 5 bars later. Smart Money In at 09:45. Smart Money Out at 10:00, 10:15 and 10:30. **No** TREND buy arrow and **no** AlphaX long anywhere near the low; an AlphaX **short** fired at 11:30 (27.73). |
| 4H: last sell arrow 2026-11-24 @ ~31.38 | TREND sell arrow 11-24 **08:00–12:00** bar, close **31.395**. Matches. |
| 4H: last buy arrow 2026-10-01 @ 78.8 | Port: 10-01, but on the 08:00 bar @ 82.21. TradingView's 78.8 is the 04:00 bar's close (78.83), so one bar later again on a line turn. |
| 4H Nov 25: line 39.23 falling, buy 42.18, sell 34.1 | Port 11-25 08:00 bar: line **39.21** falling, buy 42.59, sell 33.65. |
| 1D: line "falling 60.03" (Nov 19–20 reads) | Port 11-19: **60.03**. Exact. |
| 1D: Base Building ~Nov 5 | Port: Base Building drawn on **Nov 5** (L 36.56), confirmed Nov 12. Matches. |
| 1D: "orange ▼ ~Nov 17" | Port: AlphaX **short** on Nov 17. Same bar, but the port draws it plain, not orange: no unbroken support zone sits within 1 ATR below. Colour **not reproduced**; the cause is unknown (zone history or a misread colour). |

**Nov 27 15m** (today, the hammer at 32.00), port with extended data:
- 09:15: AlphaX short, Smart Money Out, Topping (drawn).
- 09:30: Smart Money Out (L 32.66, C 32.92).
- 09:45: **Base Building drawn on the hammer bar** (L 32.00, C 33.15). It's only known at the close of the 11:00 bar (11:15 ET, MYT 00:15).
- 10:00: **Smart Money In**, the confirming bar (C 34.04 on high volume).
- 10:30: Smart Money In (C 34.85).
- 10:45: **TREND buy arrow** @ 35.05, next to the 35.33 day high.

No AlphaX long fired. With moomoo **regular-hours-only** bars the picture changes: the TREND buy arrow fires at 09:45 (33.15) and there's no Smart Money In. **Feed the routine extended-hours data.**
