#!/usr/bin/env python3
"""Free fallback fetcher (Yahoo chart endpoint, unofficial, no key). Writes the same CSV format as
mcp_to_csv.py: time (bar START, America/New_York), open, high, low, close, volume.

Usage:
  python3 fetch_yahoo.py AXTI 15m  [--prepost] [--range 60d]   -> data/yahoo/US.AXTI_15m[_ext].csv
  python3 fetch_yahoo.py AXTI 4h   [--prepost]                 (built from 60m bars, TradingView-style bins)
  python3 fetch_yahoo.py AXTI 1d   [--range 2y]

Yahoo limits: 1m = last 7-8 days, 5m/15m/30m = last 60 days, 60m = last 730 days. Unofficial: may
rate-limit (HTTP 429) or change without notice. Use moomoo MCP data as the primary source.
4h bins: regular session -> 09:30 / 13:30; with --prepost -> 04:00 / 08:00 / 12:00 / 16:00 (as TradingView).
"""
import sys, os, json, urllib.request
import pandas as pd

def fetch(sym, interval, rng, prepost):
    url = (f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval={interval}"
           f"&range={rng}&includePrePost={'true' if prepost else 'false'}")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    j = json.load(urllib.request.urlopen(req, timeout=30))
    r = j["chart"]["result"][0]
    q = r["indicators"]["quote"][0]
    t = pd.to_datetime(r["timestamp"], unit="s", utc=True).tz_convert("America/New_York")
    df = pd.DataFrame({"time": t, "open": q["open"], "high": q["high"], "low": q["low"],
                       "close": q["close"], "volume": q["volume"]}).dropna(subset=["open", "close"])
    df["volume"] = df["volume"].fillna(0)
    if interval == "1d":
        df["time"] = df["time"].dt.normalize()
    else:  # the live bar carries the last trade time; floor it to its bar start
        step = pd.Timedelta(minutes=int(interval[:-1]) if interval.endswith("m") else 60)
        df = df.reset_index(drop=True)
        if len(df) > 1:
            prev, last = df["time"].iloc[-2], df["time"].iloc[-1]
            if (last - prev) % step != pd.Timedelta(0):
                df.loc[df.index[-1], "time"] = prev + ((last - prev) // step) * step
        df = df.drop_duplicates("time", keep="last")
    return df

def to_4h(df, prepost):
    df = df.copy()
    day = df["time"].dt.normalize()
    anchor = day + (pd.Timedelta(hours=4) if prepost else pd.Timedelta(hours=9, minutes=30))
    k = ((df["time"] - anchor) // pd.Timedelta(hours=4)).astype(int)
    df["bin"] = anchor + k * pd.Timedelta(hours=4)
    g = df.groupby("bin")
    out = pd.DataFrame({"open": g["open"].first(), "high": g["high"].max(), "low": g["low"].min(),
                        "close": g["close"].last(), "volume": g["volume"].sum()}).reset_index()
    return out.rename(columns={"bin": "time"})

def main():
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    if len(a) < 2:
        print(__doc__); sys.exit(1)
    sym, tf = a[0].replace("US.", ""), a[1]
    prepost = "--prepost" in sys.argv
    rng = None
    if "--range" in sys.argv:
        rng = sys.argv[sys.argv.index("--range") + 1]
    if tf == "4h":
        df = to_4h(fetch(sym, "60m", rng or "730d", prepost), prepost)
    else:
        default = {"1m": "7d", "5m": "60d", "15m": "60d", "30m": "60d", "60m": "730d", "1d": "5y"}
        df = fetch(sym, tf, rng or default.get(tf, "60d"), prepost)
    os.makedirs(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "yahoo"), exist_ok=True)
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "yahoo",
                       f"US.{sym}_{tf}{'_ext' if prepost else ''}.csv")
    df.to_csv(out, index=False)
    print(f"{out}: {len(df)} bars {df['time'].iloc[0]} -> {df['time'].iloc[-1]}")

if __name__ == "__main__":
    main()
