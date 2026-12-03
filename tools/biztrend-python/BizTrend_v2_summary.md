# Biz x Trend: what it is good and bad at (draft, Nov 30 2026)

Data: ETH 15m, Nov 5–18 2026, my Python copy of the Pine script vs the Biz Trend app. A signal counts as a win if price moves 2% its way before it moves 2% against it, within 24 hours.

**Good at**
- **Sell arrows:** 76% wins in both versions. This is its strongest signal.
- **Sell arrow + Smart Money Out (big volume, strong red candle):** 92% (22 of 24). Treat this as the main alert.
- **Tops (Topping):** about two-thirds win (app 67%, Pine 68%). Daily and 4H tops and sells also held up well.

**Not good at**
- **Buy arrows:** 0% (app 0 of 21, Pine 0 of 18). Never buy on an arrow alone.
- **Bottoms (Base Building):** weak, 20–26%. The Nov 5–18 4H bottoms failed. The Nov 21 4H bottom worked (+13%), but only with an AlphaX triangle and Smart Money In confirming it.
- **Trend filter:** it barely changes the overall result (app 45% vs Pine 43%). The app just gives more signals.

**How to use v2**
- Use it mainly to time exits and trims: sells, tops, and the ★ sell + Smart Money Out combo.
- Only act on a buy or bottom marked as confirmed (Smart Money In or a rising trend). Skip anything marked "?".
- When the regime label says CHOP (weak ADX), trust signals less. They are drawn faded.

**Caveats**
- One coin, two weeks, during a November downtrend. That flatters sells and hurts buys, so re-test in an uptrend before relying on the buy side.
- Paper results are too few to judge: the candle-read track has 1 trade (+$53.27) and the Biz paper track has 0 trades. The ADX 22 and ATR-percentile settings are untested defaults.
