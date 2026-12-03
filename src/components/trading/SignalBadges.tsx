import type { Confirmation, SignalSummary } from "@/engine/analysis";

export const SIGNAL_HELP: Record<string, string> = {
  "BOTTOM BUY": "Bottom Buy: a confirmed pivot low below the lower ATR band. It is drawn on the low bar but only known 5 bars later.",
  "TOP SELL": "Top Sell: a confirmed pivot high above the upper ATR band. It is drawn on the high bar but only known 5 bars later.",
  "BUY ▲": "BUY arrow: close crossed above the TREND buy level.",
  "SELL ▼": "SELL arrow: close crossed below the TREND sell level.",
  "SMART MONEY IN": "Smart Money In: volume above 2x average on an up candle.",
  "SMART MONEY OUT": "Smart Money Out: volume above 2x average on a down candle.",
};

export function SignalChip({ tf, s }: { tf: string; s: SignalSummary }) {
  if (!s.trend) return <span className="sig-chip muted" title={`${tf}: no data`}>{tf} —</span>;
  const up = s.trend === "UPTREND";
  const title = `${tf} trend ${up ? "up" : "down"}.` + (s.last ? ` Last signal: ${s.last.label}, ${s.last.barsAgo} bars ago. ${SIGNAL_HELP[s.last.label] ?? ""}` : " No directional signal in the loaded history.");
  return <span className={`sig-chip ${up ? "up" : "down"}`} title={title}>{tf} {up ? "▲" : "▼"}{s.last ? ` ${s.last.label.replace("BUY ▲", "BUY").replace("SELL ▼", "SELL")} ·${s.last.barsAgo}` : ""}</span>;
}

export function ConfirmationBadge({ conf, vwap, compact = false }: { conf: Confirmation | null; vwap?: number | null; compact?: boolean }) {
  if (!conf) return <span className="conf-badge muted" title="Loading multi-timeframe confirmation">…</span>;
  const dh = conf.dailyH4 === "up" ? "Daily+4H both up" : conf.dailyH4 === "down" ? "Daily+4H both down" : conf.dailyH4 === "split" ? "Daily and 4H disagree" : "Daily/4H unavailable";
  const items: [string, boolean | null, string][] = [
    ["D+4H", conf.dailyH4 === "up", dh],
    ["1h", conf.h1, conf.h1 === null ? "1h unavailable" : conf.h1 ? "1h shows Smart Money In or Bottom Buy in the last 10 bars" : "No 1h Smart Money In or Bottom Buy in the last 10 bars"],
    ["VWAP", conf.vwap === "reclaimed" || conf.vwap === "above", `Price vs session VWAP${vwap ? ` (${vwap.toFixed(2)})` : ""}: ${conf.vwap}`],
  ];
  const tone = conf.confirmed ? "up" : conf.score === 0 ? "down" : "gold";
  return <span className={`conf-badge ${tone}`} title={`Confirmation ${conf.score}/3. ${conf.confirmed ? "All three agree." : "Wait for all three before a full-size entry."}`}>
    <b>{conf.score}/3</b>{!compact && items.map(([label, ok, tip]) => <i key={label} className={ok ? "ok" : "no"} title={tip}>{ok ? "✓" : "✗"} {label}</i>)}
    {compact && items.map(([label, ok, tip]) => <i key={label} className={ok ? "ok" : "no"} title={`${label}: ${tip}`}>{ok ? "✓" : "✗"}</i>)}
  </span>;
}
