#!/usr/bin/env python3
"""Convert saved moomoo MCP quote_history_kline / quote_cur_kline outputs into one clean CSV.

Usage:
  python3 mcp_to_csv.py OUT.csv FILE_OR_DIR [FILE_OR_DIR ...] [--extended]

moomoo's time_key is the bar's END time for intraday bars (09:45 = the 09:30-09:45 bar).
This script writes `time` = bar START (TradingView convention): the previous bar's end on the same
day, or for the first bar of a day end-minus-interval, clamped to 09:30 ET (04:00 with --extended).
Daily/weekly bars keep their date.

Each input is a text file holding the raw MCP JSON (as written by CallDynamicTool write_to_file,
fences/truncation notes are fine). Bars are deduplicated on time_key and sorted.
Output columns: time (ISO, America/New_York), open, high, low, close, volume.
If OUT.csv already exists, new bars are merged into it (newer data wins), so a routine can append.
"""
import sys, os, re, json, glob
import pandas as pd

BAR_RE = re.compile(r'\{"change_rate":[^{}]*?"volume":\d+(?:\.\d+)?\}')

def parse_file(path):
    txt = open(path, encoding="utf-8", errors="ignore").read()
    out = []
    for b in BAR_RE.findall(txt):
        try:
            out.append(json.loads(b))
        except Exception:
            pass
    if "truncated" in txt.lower():
        sys.stderr.write(f"warning: {path} was truncated by the gateway; later bars may be missing\n")
    return out

def bars_to_df(bars):
    if not bars:
        return pd.DataFrame(columns=["time", "open", "high", "low", "close", "volume"])
    df = pd.DataFrame(bars)
    # moomoo time_key = bar START in epoch ms
    t = pd.to_datetime(df["time_key"], unit="ms", utc=True).dt.tz_convert("America/New_York")
    out = pd.DataFrame({"time": t, "open": df["open"].astype(float), "high": df["high"].astype(float),
                        "low": df["low"].astype(float), "close": df["close"].astype(float),
                        "volume": df["volume"].astype(float)})
    return out

def interval_from_name(path):
    m = re.search(r"_(\d+)(m|h)(?=[_.])", os.path.basename(path))
    if not m:
        return None
    return pd.Timedelta(minutes=int(m.group(1)) * (60 if m.group(2) == "h" else 1))

def to_bar_start(df, extended=False, step=None):
    """moomoo intraday time_key = bar end -> convert to bar start."""
    if len(df) < 2:
        return df
    df = df.sort_values("time").reset_index(drop=True)
    if step is None:
        d = df["time"].diff().dropna()
        step = d[d > pd.Timedelta(0)].min()
    if step >= pd.Timedelta(hours=20):          # daily or longer: nothing to do
        return df
    day = df["time"].dt.date
    prev_end = df["time"].shift(1)
    same_day = day == day.shift(1)
    start = df["time"].where(~same_day, prev_end)
    first = ~same_day
    open_h, open_m = (4, 0) if extended else (9, 30)
    sess_open = df["time"].dt.normalize() + pd.Timedelta(hours=open_h, minutes=open_m)
    cand = df["time"] - step
    start[first] = cand[first].where(cand[first] >= sess_open[first], sess_open[first])
    # same-day gap bigger than one step (missing bars) -> use end - step
    big = same_day & ((df["time"] - prev_end) > step)
    start[big] = cand[big]
    df["time"] = start
    return df

def main():
    if len(sys.argv) < 3:
        print(__doc__); sys.exit(1)
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    extended = "--extended" in sys.argv
    out_csv = args[0]
    files = []
    for a in args[1:]:
        files += sorted(glob.glob(os.path.join(a, "*"))) if os.path.isdir(a) else [a]
    bars = []
    for f in files:
        bars += parse_file(f)
    df = bars_to_df(bars)
    df = df.drop_duplicates("time", keep="last")
    df = to_bar_start(df, extended, interval_from_name(out_csv))
    if os.path.exists(out_csv):
        old = pd.read_csv(out_csv)
        old["time"] = pd.to_datetime(old["time"], utc=True).dt.tz_convert("America/New_York")
        df = pd.concat([old, df])
    df = df.drop_duplicates("time", keep="last").sort_values("time").reset_index(drop=True)
    df.to_csv(out_csv, index=False)
    print(f"{out_csv}: {len(df)} bars {df['time'].iloc[0] if len(df) else ''} -> {df['time'].iloc[-1] if len(df) else ''}")

if __name__ == "__main__":
    main()
