#!/usr/bin/env python3
"""Build TradingView-style higher-timeframe bars from a 15m (or 5m/1m) CSV.
Usage: python3 resample.py IN_15m.csv OUT.csv 4h|1h [--extended]
Bins are anchored at the session open like TradingView: regular 09:30 (-> 09:30/13:30 for 4h,
09:30/10:30/... for 1h); --extended anchors at 04:00 (-> 04:00/08:00/12:00/16:00 for 4h)."""
import sys, pandas as pd
a = [x for x in sys.argv[1:] if not x.startswith("--")]
ext = "--extended" in sys.argv
d = pd.read_csv(a[0]); d["time"] = pd.to_datetime(d["time"], utc=True).dt.tz_convert("America/New_York")
hours = {"4h": 4, "1h": 1, "2h": 2}[a[2]]
day = d["time"].dt.normalize()
anchor = day + (pd.Timedelta(hours=4) if ext else pd.Timedelta(hours=9, minutes=30))
k = ((d["time"] - anchor) // pd.Timedelta(hours=hours)).astype(int)
d["bin"] = anchor + k * pd.Timedelta(hours=hours)
g = d.groupby("bin")
out = pd.DataFrame({"open": g["open"].first(), "high": g["high"].max(), "low": g["low"].min(),
                    "close": g["close"].last(), "volume": g["volume"].sum()}).reset_index().rename(columns={"bin": "time"})
out.to_csv(a[1], index=False)
print(f"{a[1]}: {len(out)} bars {out['time'].iloc[0]} -> {out['time'].iloc[-1]}")
