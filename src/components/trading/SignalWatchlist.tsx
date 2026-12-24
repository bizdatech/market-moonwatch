import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { scanSymbol, type ScanResult } from "@/lib/scan";
import type { Settings } from "@/engine/bizTrendEngine";
import type { ApiKeys } from "@/lib/apiKeys";
import { normalizeSymbol, type AssetMode } from "@/services/marketData";
import { ConfirmationBadge, SignalChip } from "./SignalBadges";

export const SIGNAL_WATCH_DEFAULT = ["SOFI", "SPCH", "SPCX", "AXTL", "AXTI", "AMA", "AMAT", "SOXL", "COHX", "COHR", "WDCX", "WDC", "METU", "ETHU", "QQQ"];
export const SIGNAL_WATCH_STORAGE = "moonwatch-signal-watchlist-v1";
const REFRESH_MS = 300_000;

export function loadSignalWatch(mode: AssetMode = 'stocks'): string[] {
  try {
    const raw = localStorage.getItem(mode === 'crypto' ? 'moonwatch-crypto-signal-watchlist-v1' : SIGNAL_WATCH_STORAGE);
    const list = raw ? JSON.parse(raw) : null;
    if (Array.isArray(list)) return [...new Set(list.map((s) => normalizeSymbol(String(s))).filter(Boolean))].slice(0, 40);
  } catch { /* storage unavailable */ }
  return mode === 'crypto' ? ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'] : SIGNAL_WATCH_DEFAULT;
}

type Row = { data?: ScanResult; error?: string; loading?: boolean };

export function SignalWatchlist({ active, onSelect, getKeys, settings, mode = 'stocks' }: { mode?: AssetMode; active: string; onSelect: (symbol: string) => void; getKeys: () => ApiKeys; settings: Settings }) {
  const [symbols, setSymbols] = useState<string[]>(mode === 'crypto' ? ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'] : SIGNAL_WATCH_DEFAULT);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [draft, setDraft] = useState("");
  const [ready, setReady] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const run = useRef(0);

  useEffect(() => { setSymbols(loadSignalWatch(mode)); setReady(true); }, []);
  const persist = (list: string[]) => { setSymbols(list); try { localStorage.setItem(mode === 'crypto' ? 'moonwatch-crypto-signal-watchlist-v1' : SIGNAL_WATCH_STORAGE, JSON.stringify(list)); } catch { /* ignore */ } };

  const scan = useCallback(async (list: string[], force: boolean) => {
    const id = ++run.current;
    setRows((prev) => Object.fromEntries(list.map((s) => [s, { ...prev[s], loading: true }])));
    const queue = [...list];
    const worker = async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        try {
          const data = await scanSymbol(s, getKeys(), settingsRef.current, { force, mode });
          if (id === run.current) setRows((p) => ({ ...p, [s]: { data } }));
        } catch (e) {
          if (id === run.current) setRows((p) => ({ ...p, [s]: { ...(p[s]?.data ? { data: p[s]!.data! } : {}), error: e instanceof Error ? e.message : "Failed" } }));
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }, [getKeys, mode]);

  const key = symbols.join(",");
  useEffect(() => {
    if (!ready) return;
    void scan(symbols, false);
    const t = setInterval(() => { if (document.visibilityState === "visible") void scan(symbols, true); }, REFRESH_MS);
    return () => { clearInterval(t); run.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready, scan]);

  const add = () => {
    const raw = normalizeSymbol(draft);
    const s = mode === 'crypto' && raw && !raw.endsWith('USDT') ? `${raw}USDT` : raw;
    setDraft("");
    if (s && !symbols.includes(s)) persist([...symbols, s]);
  };
  const busy = Object.values(rows).some((r) => r.loading);

  return <aside className="signal-watch" aria-label="Signal watchlist">
    <div className="sw-head"><span title="Latest Daily and 4H signal for each ticker. Click a row to open its chart.">WATCHLIST · SIGNALS</span>
      <span className="flex gap-1"><Button variant="ghost" size="icon" className="h-6 w-6" title="Refresh all" aria-label="Refresh watchlist" onClick={() => void scan(symbols, true)} disabled={busy}><RefreshCw size={12} className={busy ? "animate-spin" : ""} /></Button></span></div>
    <form className="sw-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add ticker" aria-label="Add ticker to watchlist" maxLength={12} />
      <Button type="submit" variant="outline" size="sm">Add</Button>
      <Button type="button" variant="ghost" size="sm" title="Restore the default list" onClick={() => persist(mode === 'crypto' ? ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'] : SIGNAL_WATCH_DEFAULT)}>Reset</Button>
    </form>
    <div className="sw-list">{symbols.map((s) => {
      const r = rows[s]; const d = r?.data;
      return <div key={s} className={`sw-row ${active === s ? "active" : ""}`}>
        <button className="sw-main" onClick={() => onSelect(s)} title={`Open ${s}`}>
          <span className="sw-top"><b>{s}</b><span className="sw-price">{d?.price != null ? d.price.toFixed(2) : r?.loading ? "…" : "—"}{d?.change != null && <em className={d.change >= 0 ? "text-up" : "text-down"}> {d.change >= 0 ? "+" : ""}{d.change.toFixed(1)}%</em>}</span>
            <ConfirmationBadge conf={d?.conf ?? null} vwap={d?.vwap.vwap ?? null} compact /></span>
          <span className="sw-chips">{d ? <><SignalChip tf="D" s={d.daily} /><SignalChip tf="4H" s={d.h4} /></> : <span className="sig-chip muted">{r?.error ? "no data" : "loading…"}</span>}</span>
          {r?.error && <span className="sw-err" title={r.error}>{d ? "stale · " : ""}{r.error.slice(0, 48)}</span>}
        </button>
        <Button variant="ghost" size="icon" className="h-5 w-5 sw-x" aria-label={`Remove ${s}`} title={`Remove ${s}`} onClick={() => persist(symbols.filter((x) => x !== s))}><X size={11} /></Button>
      </div>;
    })}</div>
    <div className="sw-foot">Badge = Daily+4H up · 1h Smart Money In/Bottom Buy · VWAP held. Bottom Buy/Top Sell confirm after the selected candle count and are drawn on the earlier pivot candle. Existing scan rows update on watchlist refresh.</div>
  </aside>;
}
