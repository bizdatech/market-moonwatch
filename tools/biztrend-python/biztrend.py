#!/usr/bin/env python3
"""
Biz x Trend v1.5 (TradingView Pine v6) -> Python port of the SIGNAL logic, default inputs.
Source: /workspace/trading/biz-x-trend.pine. Spec: /workspace/trading/biz-x-trend-logic.md

Input : OHLCV CSV with columns time, open, high, low, close, volume (time = bar START, any tz;
        written by mcp_to_csv.py from moomoo MCP output, or fetch_yahoo.py).
Output: per-bar signal columns (DataFrame), a CSV in signals/, and a short text / JSON summary.

CLI
  python3 biztrend.py US.AXTI 15m                 # reads data/US.AXTI_15m.csv
  python3 biztrend.py US.AXTI 15m --csv FILE      # any CSV
  python3 biztrend.py US.AXTI 15m --date 2026-11-27   # list every label that fired that day
  python3 biztrend.py US.AXTI 4h --json           # machine-readable summary for routines
  python3 biztrend.py US.AXTI 15m --drop-last     # ignore the last (possibly unfinished) bar

Notes
- ta.* functions reproduce Pine semantics: ema/rma seeded with an SMA of the first `len`
  values, sma/stdev need a full window (stdev is population/biased like Pine), atr = rma(true range)
  with bar 0 TR = high-low, crossover(a,b) = a>b and a[1]<=b[1], pivothigh = left side non-strict,
  right side strict (TradingView behaviour), na comparisons are false.
- Warm-up: TREND line (EMA of EMA 30) needs 59 bars to exist and ~150+ to converge; AlphaX uses
  EMA 200 + pivots, so feed >= 400 bars (ideally 600+) before the bars you care about.
- Results match TradingView only if the bars match: same session (TradingView chart = extended hours
  if "ETH" is on), same adjustment, same history start for the EMAs.
"""
import sys, os, json, math, argparse
import numpy as np
import pandas as pd

# ------------------------------------------------------------------ default inputs (Pine)
P = dict(
    len=30, bandLen=14, bandMult=1.5,                       # TREND line (EMA of EMA), ATR bands
    arrowLen=26, arrowMult=1.75, sigLevel=1.0,              # old arrows: signal channel
    trendFilter=True, buyOnFlip=True, sellOnFlip=False, arrowMode="Breakout (v9)",
    volLen=20, volMult=2.0, pivLen=5, labelGap=1,           # Text labels
    ctMode="Off", minConfShow=0, confirmedOnly=False, useFixes=False, warnOn=True, warnATR=1.0,
    srSwingLen=7, srMergeATR=1.2, srMaxZones=6, srMaxAge=250, srMinTouches=2,
    boVolConfirm=True, boVolMulti=1.4, boCooldown=10, retestMaxBars=12,
    trendSwingLen=12, trendCooldown=18,
    rsiLen=14, adxLen=14, adxThresh=22, axVolLen=20,
    bbLen=20, bbMult=2.0, kcLen=20, kcMult=1.5,
    emaFastLen=21, emaMedLen=50, emaSlowLen=200,
    minConfluence=4, stretchDistATR=2.0, stretchSpreadATR=4.0, signalCooldown=12,
)

# ------------------------------------------------------------------ Pine ta.* reproductions
def _arr(x):
    return np.asarray(x, dtype=float)

def shift(x, n=1):
    x = _arr(x); out = np.full_like(x, np.nan)
    if n < len(x):
        out[n:] = x[:len(x) - n]
    return out

def sma(x, n):
    return pd.Series(_arr(x)).rolling(n, min_periods=n).mean().to_numpy()

def stdev(x, n):  # Pine ta.stdev default biased=True (population)
    return pd.Series(_arr(x)).rolling(n, min_periods=n).std(ddof=0).to_numpy()

def _seeded(x, n, alpha):
    """Pine ema/rma: first value = sma(x, n) on the first bar it exists, then recursive."""
    x = _arr(x); out = np.full_like(x, np.nan)
    s = sma(x, n); prev = np.nan
    for i in range(len(x)):
        if np.isnan(prev):
            prev = s[i]                      # na until a full window exists
        elif np.isnan(x[i]):
            prev = np.nan
        else:
            prev = alpha * x[i] + (1 - alpha) * prev
        out[i] = prev
    return out

def ema(x, n): return _seeded(x, n, 2.0 / (n + 1))
def rma(x, n): return _seeded(x, n, 1.0 / n)

def wma(x, n):
    w = np.arange(1, n + 1, dtype=float)
    return pd.Series(_arr(x)).rolling(n, min_periods=n).apply(lambda a: np.dot(a, w) / w.sum(), raw=True).to_numpy()

def true_range(h, l, c, handle_na=True):
    h, l, c = _arr(h), _arr(l), _arr(c); pc = shift(c)
    tr = np.maximum(h - l, np.maximum(np.abs(h - pc), np.abs(l - pc)))
    tr[0] = (h[0] - l[0]) if handle_na else np.nan
    return tr

def atr(h, l, c, n): return rma(true_range(h, l, c, True), n)

def highest(x, n): return pd.Series(_arr(x)).rolling(n, min_periods=n).max().to_numpy()
def lowest(x, n):  return pd.Series(_arr(x)).rolling(n, min_periods=n).min().to_numpy()

def crossover(a, b):
    a, b = _arr(a), _arr(b)
    return (a > b) & (shift(a) <= shift(b))

def crossunder(a, b):
    a, b = _arr(a), _arr(b)
    return (a < b) & (shift(a) >= shift(b))

def pivothigh(x, L, R):
    """Value on the CONFIRMATION bar (pivot bar + R), else nan. Left non-strict, right strict."""
    x = _arr(x); out = np.full_like(x, np.nan)
    for i in range(L + R, len(x)):
        c = x[i - R]
        if np.isnan(c): continue
        left = x[i - R - L:i - R]; right = x[i - R + 1:i + 1]
        if np.isnan(left).any() or np.isnan(right).any(): continue
        if (left > c).any() or (right >= c).any(): continue
        out[i] = c
    return out

def pivotlow(x, L, R):
    x = _arr(x); out = np.full_like(x, np.nan)
    for i in range(L + R, len(x)):
        c = x[i - R]
        if np.isnan(c): continue
        left = x[i - R - L:i - R]; right = x[i - R + 1:i + 1]
        if np.isnan(left).any() or np.isnan(right).any(): continue
        if (left < c).any() or (right <= c).any(): continue
        out[i] = c
    return out

def rsi(x, n):
    x = _arr(x); ch = x - shift(x)
    up = rma(np.where(np.isnan(ch), np.nan, np.maximum(ch, 0)), n)
    dn = rma(np.where(np.isnan(ch), np.nan, np.maximum(-ch, 0)), n)
    with np.errstate(divide="ignore", invalid="ignore"):
        r = np.where(dn == 0, 100.0, np.where(up == 0, 0.0, 100 - 100 / (1 + up / dn)))
    r[np.isnan(up) | np.isnan(dn)] = np.nan
    return r

def macd(x, f=12, s=26, sig=9):
    m = ema(x, f) - ema(x, s); sg = ema(m, sig)
    return m, sg, m - sg

def stoch(c, h, l, n):
    hh, ll = highest(h, n), lowest(l, n)
    with np.errstate(divide="ignore", invalid="ignore"):
        return 100 * (_arr(c) - ll) / (hh - ll)

def fixnan(x):
    return pd.Series(_arr(x)).ffill().to_numpy()

def dmi(h, l, c, n, lensig):
    h, l = _arr(h), _arr(l)
    up = h - shift(h); down = -(l - shift(l))
    plusDM = np.where(np.isnan(up), np.nan, np.where((up > down) & (up > 0), up, 0.0))
    minusDM = np.where(np.isnan(down), np.nan, np.where((down > up) & (down > 0), down, 0.0))
    trur = rma(true_range(h, l, c, handle_na=False), n)
    with np.errstate(divide="ignore", invalid="ignore"):
        plus = fixnan(100 * rma(plusDM, n) / trur)
        minus = fixnan(100 * rma(minusDM, n) / trur)
        s = plus + minus
        adx = 100 * rma(np.abs(plus - minus) / np.where(s == 0, 1, s), lensig)
    return plus, minus, adx

def linreg(x, n, offset=0):
    xs = np.arange(n, dtype=float)
    def f(a):
        slope, intercept = np.polyfit(xs, a, 1)
        return intercept + slope * (n - 1 - offset)
    return pd.Series(_arr(x)).rolling(n, min_periods=n).apply(f, raw=True).to_numpy()

# ------------------------------------------------------------------ main computation
def compute(df, p=None):
    p = {**P, **(p or {})}
    df = df.reset_index(drop=True).copy()
    o, h, l, c, v = (df[k].to_numpy(dtype=float) for k in ["open", "high", "low", "close", "volume"])
    n = len(df); idx = np.arange(n)

    # ---- TREND line + bands (lines 175-198)
    e1 = ema(c, p["len"]); mid = ema(e1, p["len"])             # "EMA of EMA"
    atrV = atr(h, l, c, p["bandLen"])
    off = atrV * p["bandMult"]
    upper, lower = mid + off, mid - off
    rising = mid > shift(mid)

    # ---- old arrows / signal channel (200-229)
    aMid = ema(ema(c, p["arrowLen"]), p["arrowLen"])
    aOff = atrV * p["arrowMult"]
    aUpper, aLower = aMid + aOff, aMid - aOff
    buyLvl, sellLvl = aMid + aOff * p["sigLevel"], aMid - aOff * p["sigLevel"]
    buyCross, sellCross = crossover(c, buyLvl), crossunder(c, sellLvl)
    buyState = (c > buyLvl) & rising
    sellState = (c < sellLvl) & ~rising
    buyFlip = buyState & ~np.r_[False, buyState[:-1]]
    sellFlip = sellState & ~np.r_[False, sellState[:-1]]
    if p["trendFilter"]:
        breakBuy = buyFlip if p["buyOnFlip"] else (buyCross & rising)
        breakSell = sellFlip if p["sellOnFlip"] else (sellCross & ~rising)
    else:
        breakBuy, breakSell = buyCross, sellCross
    pullBuy = crossover(c, mid) & rising
    pullSell = crossunder(c, mid) & ~rising
    usePull = p["arrowMode"] == "Pullback to line (test)"
    buySig = pullBuy if usePull else breakBuy
    sellSig = pullSell if usePull else breakSell

    # ---- Text labels (232-260)
    volAvg = sma(v, p["volLen"])
    rng = h - l
    with np.errstate(divide="ignore", invalid="ignore"):
        strongUp = (rng > 0) & (c > o) & ((c - l) / np.where(rng > 0, rng, 1) > 0.7)
        strongDn = (rng > 0) & (c < o) & ((h - c) / np.where(rng > 0, rng, 1) > 0.7)
    instIn = (v > volAvg * p["volMult"]) & strongUp
    instOut = (v > volAvg * p["volMult"]) & strongDn
    L = p["pivLen"]
    pH, pL = pivothigh(h, L, L), pivotlow(l, L, L)
    topSig = ~np.isnan(pH) & (shift(h, L) > shift(aUpper, L))
    botSig = ~np.isnan(pL) & (shift(l, L) < shift(aLower, L))
    # labelGap gate (default 1 = every qualifying bar)
    def gate(cond):
        out = np.zeros(n, bool); last = -100000
        for i in range(n):
            if cond[i] and i - last >= p["labelGap"]:
                out[i] = True; last = i
        return out
    lblIn, lblOut, lblTop, lblBot = gate(instIn), gate(instOut), gate(topSig), gate(botSig)
    # Topping/Base Building are DRAWN on the pivot bar (bar_index - pivLen) but only KNOWN pivLen bars later
    zhuding_drawn = np.zeros(n, bool); zhudi_drawn = np.zeros(n, bool)
    for i in np.where(lblTop)[0]: zhuding_drawn[i - L] = True
    for i in np.where(lblBot)[0]: zhudi_drawn[i - L] = True

    # ---- AlphaX engine (324-)
    atrVal = atr(h, l, c, 14)
    emaFast, emaMedium, emaSlow = ema(c, p["emaFastLen"]), ema(c, p["emaMedLen"]), ema(c, p["emaSlowLen"])
    emaTrendBull = (emaFast > emaMedium) & (emaMedium > emaSlow)
    emaTrendBear = (emaFast < emaMedium) & (emaMedium < emaSlow)
    emaFastAbove = emaFast > emaMedium
    priceAboveEma, priceBelowEma = c > emaSlow, c < emaSlow

    diPlus, diMinus, adxValue = dmi(h, l, c, p["adxLen"], p["adxLen"])
    adxTrending = adxValue > p["adxThresh"]
    adxBullDom, adxBearDom = diPlus > diMinus, diMinus > diPlus
    adxStrongBull, adxStrongBear = adxTrending & adxBullDom, adxTrending & adxBearDom

    bbBasis = sma(c, p["bbLen"]); bbDev = stdev(c, p["bbLen"]) * p["bbMult"]
    bbUpper, bbLower = bbBasis + bbDev, bbBasis - bbDev
    kcBasis = ema(c, p["kcLen"]); kcRange = atr(h, l, c, p["kcLen"]) * p["kcMult"]
    kcUpper, kcLower = kcBasis + kcRange, kcBasis - kcRange
    sqzOn = (bbLower > kcLower) & (bbUpper < kcUpper)
    sqzOff = ~sqzOn
    sqzFired = np.r_[False, sqzOn[:-1]] & sqzOff
    sqzMom = linreg(c - ((highest(h, p["kcLen"]) + lowest(l, p["kcLen"])) / 2 + kcBasis) / 2, p["kcLen"], 0)
    sqzMomUp = (sqzMom > 0) & (sqzMom > shift(sqzMom))
    sqzMomDown = (sqzMom < 0) & (sqzMom < shift(sqzMom))

    volSma = sma(v, p["axVolLen"])
    volSpike = v > volSma * p["boVolMulti"]
    volAboveAvg = v > volSma

    rsiRaw = rsi(c, p["rsiLen"]); rsiS = ema(rsiRaw, 5)
    rsiSlopeUp = (rsiS > shift(rsiS)) & (rsiS > shift(rsiS, 2))
    rsiSlopeDown = (rsiS < shift(rsiS)) & (rsiS < shift(rsiS, 2))
    rsiOB, rsiOS = rsiRaw > 70, rsiRaw < 30
    mLine, mSig, mHist = macd(c, 12, 26, 9)
    macdBull, macdBear = mLine > mSig, mLine < mSig
    macdMomUp, macdMomDown = mHist > shift(mHist), mHist < shift(mHist)
    stK = stoch(c, h, l, 14); stD = sma(stK, 3)
    stochBull = (stK > stD) & (stK < 80); stochBear = (stK < stD) & (stK > 20)
    momBullCount = (rsiSlopeUp & (rsiRaw > 40)).astype(int) + macdBull + macdMomUp + stochBull
    momBearCount = (rsiSlopeDown & (rsiRaw < 60)).astype(int) + macdBear + macdMomDown + stochBear
    momBullish, momBearish = momBullCount >= 2, momBearCount >= 2

    # RSI divergence: only active when useFixes=True (default False -> always false)
    rsiBullDiv = np.zeros(n, bool); rsiBearDiv = np.zeros(n, bool)
    if p["useFixes"]:
        rPH, rPL = pivothigh(rsiRaw, 5, 5), pivotlow(rsiRaw, 5, 5)
        pRL = pPL = pRLB = cRL = cPL = cRLB = np.nan
        pRH = pPH = pRHB = cRH = cPH = cRHB = np.nan
        for i in range(n):
            if not np.isnan(rPL[i]):
                pRL, pPL, pRLB = cRL, cPL, cRLB; cRL, cPL, cRLB = rPL[i], l[i - 5], i - 5
            if not np.isnan(rPH[i]):
                pRH, pPH, pRHB = cRH, cPH, cRHB; cRH, cPH, cRHB = rPH[i], h[i - 5], i - 5
            rsiBullDiv[i] = (not np.isnan(rPL[i])) and cPL < pPL and cRL > pRL and 5 <= cRLB - pRLB <= 50
            rsiBearDiv[i] = (not np.isnan(rPH[i])) and cPH > pPH and cRH < pRH and 5 <= cRHB - pRHB <= 50

    srPivH, srPivL = pivothigh(h, p["srSwingLen"], p["srSwingLen"]), pivotlow(l, p["srSwingLen"], p["srSwingLen"])
    tPivH, tPivL = pivothigh(h, p["trendSwingLen"], p["trendSwingLen"]), pivotlow(l, p["trendSwingLen"], p["trendSwingLen"])

    bodySize = np.abs(c - o); candleRng = h - l
    upperWick = h - np.maximum(c, o); lowerWick = np.minimum(c, o) - l
    bullEngulf = (c > o) & (shift(c) < shift(o)) & (c > shift(o)) & (o < shift(c))
    bearEngulf = (c < o) & (shift(c) > shift(o)) & (c < shift(o)) & (o > shift(c))
    pinBarBull = (lowerWick > bodySize * 2) & (lowerWick > upperWick * 2) & (candleRng > atrVal * 0.5)
    pinBarBear = (upperWick > bodySize * 2) & (upperWick > lowerWick * 2) & (candleRng > atrVal * 0.5)
    strongBullC = (c > o) & (bodySize > candleRng * 0.6)
    strongBearC = (c < o) & (bodySize > candleRng * 0.6)

    cols = {k: np.zeros(n, bool) for k in ["atSup", "atRes", "boUp", "boDn", "retBull", "retBear",
            "lblUptrend", "lblDowntrend", "bull", "bear", "warnBull", "warnBear", "nearSupBelow", "nearResAbove"]}
    trendDirA = np.zeros(n, int); bullCFa = np.zeros(n, int); bearCFa = np.zeros(n, int)
    bullConfA = np.zeros(n); bearConfA = np.zeros(n); structTxt = [""] * n
    zones = []                       # list of dicts (SRZone)
    dbg_zones = None
    lastBreakoutBar = 0
    tLastHigh = tPrevHigh = tLastLow = tPrevLow = np.nan
    trendDir = 0; lastTrendLabelBar = 0
    lastSigBar = 0
    ctLine = p["ctMode"] in ("TREND line", "Both"); ctAlpha = p["ctMode"] in ("AlphaX trend", "Both")
    nan = float("nan")

    def gt(a, b): return (a > b) if not (math.isnan(a) or math.isnan(b)) else False

    for i in range(n):
        A = atrVal[i]
        mergeThresh = A * p["srMergeATR"]
        def find(price):
            for j, z in enumerate(zones):
                if z["active"] and abs(z["level"] - price) < mergeThresh:
                    return j
            return -1
        for piv, isSup in ((srPivH[i], False), (srPivL[i], True)):
            if math.isnan(piv): continue
            j = find(piv)
            if j >= 0:
                z = zones[j]
                z["level"] = (z["level"] * z["touches"] + piv) / (z["touches"] + 1)
                z["touches"] += 1
                if isSup: z["isSupport"] = True
                z["upper"] = z["level"] + A * 0.25; z["lower"] = z["level"] - A * 0.25
            else:
                if len(zones) >= p["srMaxZones"]:
                    zones.pop(0)
                zb = i - p["srSwingLen"]
                zones.append(dict(level=piv, upper=piv + A * 0.25, lower=piv - A * 0.25, firstBar=zb,
                                  touches=1, isSupport=isSup, broken=False, retested=False, breakBar=0, active=True))
        atSup = atRes = boUp = boDn = retBull = retBear = False
        for j in range(len(zones) - 1, -1, -1):
            z = zones[j]
            if not z["active"]: continue
            if i - z["firstBar"] > p["srMaxAge"]:
                z["active"] = False; zones.pop(j); continue
            confirmed = z["touches"] >= p["srMinTouches"]
            if not z["broken"] and confirmed and l[i] <= z["upper"] and h[i] >= z["lower"]:
                if z["isSupport"]: atSup = True
                else: atRes = True
            if not z["broken"] and confirmed and (i - lastBreakoutBar) >= p["boCooldown"]:
                volOK = (not p["boVolConfirm"]) or volSpike[i] or volAboveAvg[i]
                bm = A * 0.15
                strong = bodySize[i] > candleRng[i] * 0.4
                pc = c[i - 1] if i > 0 else nan
                if (not z["isSupport"]) and gt(c[i], z["upper"] + bm) and (pc <= z["upper"]) and volOK and strong:
                    if (not rsiOB[i]) or adxStrongBull[i]:
                        z["broken"] = True; z["breakBar"] = i; boUp = True; lastBreakoutBar = i; z["isSupport"] = True
                if z["isSupport"] and not z["broken"] and (c[i] < z["lower"] - bm) and (pc >= z["lower"]) and volOK and strong:
                    if (not rsiOS[i]) or adxStrongBear[i]:
                        z["broken"] = True; z["breakBar"] = i; boDn = True; lastBreakoutBar = i; z["isSupport"] = False
            if z["broken"] and not z["retested"] and 2 <= i - z["breakBar"] <= p["retestMaxBars"]:
                if z["isSupport"] and l[i] <= z["upper"] and l[i] >= z["lower"] and c[i] > z["level"] and c[i] > o[i]:
                    z["retested"] = True; retBull = True
                if (not z["isSupport"]) and h[i] >= z["lower"] and h[i] <= z["upper"] and c[i] < z["level"] and c[i] < o[i]:
                    z["retested"] = True; retBear = True

        # trend structure
        if not math.isnan(tPivH[i]): tPrevHigh, tLastHigh = tLastHigh, tPivH[i]
        if not math.isnan(tPivL[i]): tPrevLow, tLastLow = tLastLow, tPivL[i]
        hh = gt(tLastHigh, tPrevHigh); hl = gt(tLastLow, tPrevLow)
        lh = gt(tPrevHigh, tLastHigh); ll = gt(tPrevLow, tLastLow)
        structBull, structBear = hh and hl, lh and ll
        if structBull and trendDir != 1 and (i - lastTrendLabelBar) >= p["trendCooldown"]:
            trendDir = 1; lastTrendLabelBar = i; cols["lblUptrend"][i] = True
        if structBear and trendDir != -1 and (i - lastTrendLabelBar) >= p["trendCooldown"]:
            trendDir = -1; lastTrendLabelBar = i; cols["lblDowntrend"][i] = True
        structTxt[i] = "HH+HL" if structBull else "LH+LL" if structBear else "HH" if hh else "LL" if ll else "flat"

        up = c[i] > o[i]; dn = c[i] < o[i]
        bullCF = (int(atSup) + int(boUp) + int(retBull) + int(trendDir == 1 or structBull) + int(momBullish[i])
                  + int(rsiBullDiv[i] or bullEngulf[i] or pinBarBull[i]) + int(volAboveAvg[i] and up)
                  + int(emaTrendBull[i] or (priceAboveEma[i] and emaFastAbove[i])) + int(adxStrongBull[i])
                  + int((sqzFired[i] and sqzMomUp[i]) or (sqzOff[i] and sqzMomUp[i])))
        bearCF = (int(atRes) + int(boDn) + int(retBear) + int(trendDir == -1 or structBear) + int(momBearish[i])
                  + int(rsiBearDiv[i] or bearEngulf[i] or pinBarBear[i]) + int(volAboveAvg[i] and dn)
                  + int(emaTrendBear[i] or (priceBelowEma[i] and not emaFastAbove[i])) + int(adxStrongBear[i])
                  + int((sqzFired[i] and sqzMomDown[i]) or (sqzOff[i] and sqzMomDown[i])))
        dist = abs(c[i] - emaFast[i]) / A if A else nan
        spread = abs(emaFast[i] - emaSlow[i]) / A if A else nan
        # bull confidence
        cb = 0.0
        cb += 14 if atSup else 0; cb += 16 if boUp else 0; cb += 20 if retBull else 0
        cb += 10 if trendDir == 1 else (6 if structBull else 0)
        cb += 8 if momBullish[i] else 0; cb += 4 if momBullCount[i] >= 3 else 0; cb += 8 if rsiBullDiv[i] else 0
        cb += 6 if bullEngulf[i] else (5 if pinBarBull[i] else (2 if strongBullC[i] else 0))
        cb += 4 if (volAboveAvg[i] and up) else 0; cb += 4 if (volSpike[i] and up) else 0
        cb += 8 if emaTrendBull[i] else (4 if (priceAboveEma[i] and emaFastAbove[i]) else 0)
        cb += 8 if adxStrongBull[i] else (4 if (adxBullDom[i] and adxTrending[i]) else 0)
        cb += 10 if (sqzFired[i] and sqzMomUp[i]) else (3 if (sqzOff[i] and sqzMomUp[i]) else 0)
        cb -= 10 if rsiOB[i] else 0; cb -= 8 if not adxTrending[i] else 0; cb -= 12 if trendDir == -1 else 0
        cb -= 8 if (not atSup and not boUp and not retBull) else 0
        cb -= 6 if gt(dist, p["stretchDistATR"] * 1.5) else (3 if gt(dist, p["stretchDistATR"]) else 0)
        cb -= 4 if gt(spread, p["stretchSpreadATR"] * 1.5) else (2 if gt(spread, p["stretchSpreadATR"]) else 0)
        cb -= 4 if not volAboveAvg[i] else 0; cb -= 5 if sqzOn[i] else 0
        cb = max(0.0, min(100.0, cb))
        # bear confidence
        cr = 0.0
        cr += 14 if atRes else 0; cr += 16 if boDn else 0; cr += 20 if retBear else 0
        cr += 10 if trendDir == -1 else (6 if structBear else 0)
        cr += 8 if momBearish[i] else 0; cr += 4 if momBearCount[i] >= 3 else 0; cr += 8 if rsiBearDiv[i] else 0
        cr += 6 if bearEngulf[i] else (5 if pinBarBear[i] else (2 if strongBearC[i] else 0))
        cr += 4 if (volAboveAvg[i] and dn) else 0; cr += 4 if (volSpike[i] and dn) else 0
        cr += 8 if emaTrendBear[i] else (4 if (priceBelowEma[i] and not emaFastAbove[i]) else 0)
        cr += 8 if adxStrongBear[i] else (4 if (adxBearDom[i] and adxTrending[i]) else 0)
        cr += 10 if (sqzFired[i] and sqzMomDown[i]) else (3 if (sqzOff[i] and sqzMomDown[i]) else 0)
        cr -= 10 if rsiOS[i] else 0; cr -= 8 if not adxTrending[i] else 0; cr -= 12 if trendDir == 1 else 0
        cr -= 8 if (not atRes and not boDn and not retBear) else 0
        if p["useFixes"]:
            cr -= 6 if gt(dist, p["stretchDistATR"] * 1.5) else (3 if gt(dist, p["stretchDistATR"]) else 0)
            cr -= 4 if gt(spread, p["stretchSpreadATR"] * 1.5) else (2 if gt(spread, p["stretchSpreadATR"]) else 0)
        else:
            cr -= 6 if gt(dist, 3.0) else 0
        cr -= 4 if not volAboveAvg[i] else 0; cr -= 5 if sqzOn[i] else 0
        cr = max(0.0, min(100.0, cr))

        cdOK = (i - lastSigBar) >= p["signalCooldown"]
        fakeBO = (boUp and rsiOB[i]) or (boDn and rsiOS[i])
        overext = gt(dist, 3.5)
        axTrend = adxTrending[i] or sqzFired[i]
        bodyRatio = bodySize[i] / candleRng[i] if candleRng[i] > 0 else 0.0
        strongCandle = bodyRatio > 0.35
        bullStruct = atSup or boUp or retBull or trendDir == 1
        bearStruct = atRes or boDn or retBear or trendDir == -1
        barOK = True   # historical bars are always confirmed; live bar: see spec (repaint)
        blockBull = (ctLine and not rising[i]) or (ctAlpha and trendDir == -1)
        blockBear = (ctLine and rising[i]) or (ctAlpha and trendDir == 1)
        bull = (bullCF >= p["minConfluence"] and cdOK and up and axTrend and strongCandle and not fakeBO
                and not overext and bullStruct and barOK and not blockBull and cb >= p["minConfShow"])
        bear = (bearCF >= p["minConfluence"] and cdOK and dn and axTrend and strongCandle and not fakeBO
                and not overext and bearStruct and barOK and not blockBear and cr >= p["minConfShow"])
        if bull and bear:
            if bullCF > bearCF: bear = False
            elif bearCF > bullCF: bull = False
            else: bull = bear = False
        nsb = nra = False
        for z in zones:
            if z["active"] and not z["broken"]:
                if z["isSupport"] and z["upper"] >= c[i] - A * p["warnATR"] and z["lower"] < c[i]: nsb = True
                if (not z["isSupport"]) and z["lower"] <= c[i] + A * p["warnATR"] and z["upper"] > c[i]: nra = True
        if bull or bear:
            lastSigBar = i
        cols["atSup"][i], cols["atRes"][i], cols["boUp"][i], cols["boDn"][i] = atSup, atRes, boUp, boDn
        cols["retBull"][i], cols["retBear"][i] = retBull, retBear
        cols["bull"][i], cols["bear"][i] = bull, bear
        cols["warnBull"][i] = p["warnOn"] and bull and nra
        cols["warnBear"][i] = p["warnOn"] and bear and nsb
        cols["nearSupBelow"][i], cols["nearResAbove"][i] = nsb, nra
        if p.get("_debug_bar") == i:
            dbg_zones = [dict(z) for z in zones]
        trendDirA[i] = trendDir; bullCFa[i] = bullCF; bearCFa[i] = bearCF; bullConfA[i] = cb; bearConfA[i] = cr

    grade = lambda x: "A+" if x >= 70 else "A" if x >= 55 else "B" if x >= 40 else "C" if x >= 25 else "D"
    out = pd.DataFrame({
        "time": df["time"], "open": o, "high": h, "low": l, "close": c, "volume": v,
        "trend_line": mid, "trend_rising": rising, "band_upper": upper, "band_lower": lower,
        "sig_mid": aMid, "buy_level": buyLvl, "sell_level": sellLvl,
        "TREND_buy_arrow": buySig, "TREND_sell_arrow": sellSig,
        "smart_money_in": lblIn, "smart_money_out": lblOut,
        "topping_confirmed": lblTop, "base_building_confirmed": lblBot,
        "topping_drawn": zhuding_drawn, "base_building_drawn": zhudi_drawn,
        "breakout_up": cols["boUp"], "breakout_down": cols["boDn"],
        "retest_up": cols["retBull"], "retest_down": cols["retBear"],
        "uptrend_label": cols["lblUptrend"], "downtrend_label": cols["lblDowntrend"],
        "alphax_long": cols["bull"] & ~cols["warnBull"], "alphax_short": cols["bear"] & ~cols["warnBear"],
        "alphax_long_warn": cols["warnBull"], "alphax_short_warn": cols["warnBear"],
        "at_support": cols["atSup"], "at_resistance": cols["atRes"],
        "trendDir": trendDirA, "struct": structTxt,
        "bullCF": bullCFa, "bearCF": bearCFa, "bullConf": bullConfA.round(1), "bearConf": bearConfA.round(1),
        "bull_grade": [grade(x) for x in bullConfA], "bear_grade": [grade(x) for x in bearConfA],
        "vol_spike": volSpike, "rsi": rsiRaw, "adx": adxValue, "atr14": atrVal,
        "ema21": emaFast, "ema50": emaMedium, "ema200": emaSlow, "squeeze_on": sqzOn,
    })
    out.attrs["zones_at_debug_bar"] = dbg_zones
    out.attrs["zones_last"] = [dict(z) for z in zones]
    return out

EVENT_COLS = [("TREND_buy_arrow", "TREND buy arrow (old buy arrow)"),
              ("TREND_sell_arrow", "TREND sell arrow (old sell arrow)"),
              ("alphax_long", "AlphaX LONG triangle"), ("alphax_short", "AlphaX SHORT triangle"),
              ("alphax_long_warn", "AlphaX LONG (orange warn: just below resistance)"),
              ("alphax_short_warn", "AlphaX SHORT (orange warn: just above support)"),
              ("smart_money_in", "Smart Money In"), ("smart_money_out", "Smart Money Out"),
              ("base_building_drawn", "Base Building (drawn here; known 5 bars later)"),
              ("topping_drawn", "Topping (drawn here; known 5 bars later)"),
              ("breakout_up", "BREAKOUT ▲"), ("breakout_down", "BREAKOUT ▼"),
              ("retest_up", "RETEST ▲"), ("retest_down", "RETEST ▼"),
              ("uptrend_label", "UPTREND ▲ (AlphaX structure)"), ("downtrend_label", "DOWNTREND ▼ (AlphaX structure)")]

def events(out, mask=None):
    rows = []
    sub = out if mask is None else out[mask]
    for i, r in sub.iterrows():
        tags = [name for col, name in EVENT_COLS if r[col]]
        if tags:
            rows.append((r["time"], r["open"], r["high"], r["low"], r["close"], int(r["volume"]), tags))
    return rows

def load_csv(path):
    df = pd.read_csv(path)
    df["time"] = pd.to_datetime(df["time"], utc=True).dt.tz_convert("America/New_York")
    return df.sort_values("time").drop_duplicates("time", keep="last").reset_index(drop=True)

def bar_is_forming(df):
    """True if the last bar has not closed yet (bar start + interval > now)."""
    if len(df) < 3: return False
    step = df["time"].diff().dropna().median()
    now = pd.Timestamp.now(tz="America/New_York")
    t = df["time"].iloc[-1]
    if step >= pd.Timedelta(hours=20):            # daily+: forming until 16:00 ET that day
        return now < t.normalize() + pd.Timedelta(hours=16)
    return t + step > now

def summary(out, sym, tf):
    last = out.iloc[-1]
    def last_event(col):
        s = out[out[col]]
        if s.empty: return None
        r = s.iloc[-1]
        return {"time": str(r["time"]), "close": round(float(r["close"]), 4), "bars_ago": int(len(out) - 1 - s.index[-1])}
    return {
        "symbol": sym, "tf": tf, "bars": len(out), "last_bar": str(last["time"]),
        "close": round(float(last["close"]), 4),
        "trend_line": round(float(last["trend_line"]), 4), "trend_rising": bool(last["trend_rising"]),
        "buy_level": round(float(last["buy_level"]), 4), "sell_level": round(float(last["sell_level"]), 4),
        "band_upper": round(float(last["band_upper"]), 4), "band_lower": round(float(last["band_lower"]), 4),
        "bullCF": int(last["bullCF"]), "bearCF": int(last["bearCF"]),
        "bullConf": float(last["bullConf"]), "bearConf": float(last["bearConf"]), "alphax_trendDir": int(last["trendDir"]),
        "last": {col: last_event(col) for col, _ in EVENT_COLS},
        "on_last_bar": [name for col, name in EVENT_COLS if last[col]],
        "warmup_ok": len(out) >= 400,
    }

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("symbol"); ap.add_argument("tf")
    ap.add_argument("--csv"); ap.add_argument("--date"); ap.add_argument("--json", action="store_true")
    ap.add_argument("--drop-last", action="store_true", help="always drop the last bar")
    ap.add_argument("--keep-live", action="store_true", help="keep a still-forming last bar (default: dropped)")
    ap.add_argument("--last", type=int, default=12)
    a = ap.parse_args()
    here = os.path.dirname(os.path.abspath(__file__))
    path = a.csv or os.path.join(here, "data", f"{a.symbol}_{a.tf}.csv")
    df = load_csv(path)
    live = bar_is_forming(df)
    if a.drop_last or (live and not a.keep_live):
        df = df.iloc[:-1]
        if live and not a.json: print("note: last bar still forming -> dropped (use --keep-live to include it)")
    out = compute(df)
    os.makedirs(os.path.join(here, "signals"), exist_ok=True)
    tag = os.path.splitext(os.path.basename(path))[0]
    out.to_csv(os.path.join(here, "signals", f"{tag}_signals.csv"), index=False)
    s = summary(out, a.symbol, a.tf)
    if a.json:
        print(json.dumps(s, ensure_ascii=False, indent=1)); return
    print(f"{a.symbol} {a.tf}  bars={len(out)}  last={s['last_bar']}  close={s['close']}"
          + ("" if s["warmup_ok"] else "  [WARNING: <400 bars, values not converged]"))
    print(f"TREND line {s['trend_line']} ({'rising' if s['trend_rising'] else 'falling'})  buy lvl {s['buy_level']}  sell lvl {s['sell_level']}")
    for col, name in EVENT_COLS[:2]:
        e = s["last"][col]; print(f"  last {name}: {e}")
    if a.date:
        m = out["time"].dt.strftime("%Y-%m-%d") == a.date
    else:
        m = out.index >= len(out) - a.last
    for t, op, hi, lo, cl, vol, tags in events(out, m):
        print(f"{t:%Y-%m-%d %H:%M} O{op:.2f} H{hi:.2f} L{lo:.2f} C{cl:.2f} V{vol}: " + " | ".join(tags))

if __name__ == "__main__":
    main()
