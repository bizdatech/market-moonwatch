#!/usr/bin/env python3
"""Fill gaps in a moomoo CSV with bars from a fallback CSV (e.g. Yahoo), primary wins on overlap.
Usage: python3 merge_csv.py PRIMARY.csv FALLBACK.csv OUT.csv
Adds a `src` column (primary/fallback). Use it for warm-up history or the post-market bars the
connectors gateway truncates (moomoo extended 15m days are ~64 bars, the gateway keeps ~60)."""
import sys, pandas as pd
def load(p):
    d = pd.read_csv(p); d["time"] = pd.to_datetime(d["time"], utc=True).dt.tz_convert("America/New_York"); return d
a, b = load(sys.argv[1]), load(sys.argv[2])
a["src"] = "primary"; b["src"] = "fallback"
b = b[~b["time"].isin(a["time"])]
out = pd.concat([a, b]).sort_values("time").reset_index(drop=True)
out.to_csv(sys.argv[3], index=False)
print(f"{sys.argv[3]}: {len(out)} bars ({(out.src=='primary').sum()} primary, {(out.src=='fallback').sum()} fallback)")
