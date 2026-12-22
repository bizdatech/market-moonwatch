import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { MoomooReadings as Readings } from '@/lib/moomoo';
import { getLevelsEnabled, setLevelsEnabled, setMoomooLevels } from '@/lib/moomooLevels';

const CACHE_MS = 60_000;
const CONNECTED_KEY = 'moomoo-connected';
const cache = new Map<string, { data: Readings; cachedAt: number }>();

function publish(symbol: string, d: Readings) {
  if (d.connected) setMoomooLevels(symbol, { putFloor: d.putFloor?.strike ?? null, callWall: d.callWall?.strike ?? null, maxPain: d.maxPain?.strike ?? null });
}

function wasConnected() {
  try { return window.sessionStorage.getItem(CONNECTED_KEY) === 'true'; } catch { return false; }
}

function rememberConnection(connected: boolean) {
  try { window.sessionStorage.setItem(CONNECTED_KEY, String(connected)); } catch { /* Storage can be unavailable. */ }
}

export function MoomooReadings({ symbol, price, compact = false }: { symbol: string; price: number; compact?: boolean }) {
  const [data, setData] = useState<Readings | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [connectedBefore, setConnectedBefore] = useState(false);
  const [onChart, setOnChart] = useState(true);
  useEffect(() => setOnChart(getLevelsEnabled()), []);
  const request = useRef<AbortController | null>(null);
  const priceRef = useRef(price);
  priceRef.current = price;

  const load = useCallback(async () => {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/moomoo?json=1&s=${encodeURIComponent(symbol)}&price=${priceRef.current}`, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error('request');
      const next = await response.json() as Readings;
      cache.set(symbol, { data: next, cachedAt: Date.now() });
      rememberConnection(next.connected);
      if (controller.signal.aborted || request.current !== controller) return;
      publish(symbol, next); setData(next); setConnectedBefore(next.connected);
    } catch { if (!controller.signal.aborted && request.current === controller) setError('Moomoo did not answer. Try again.'); }
    finally { if (!controller.signal.aborted && request.current === controller) setBusy(false); }
  }, [symbol]);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    request.current?.abort(); setError('');
    const cached = cache.get(symbol);
    const fresh = cached && Date.now() - cached.cachedAt < CACHE_MS ? cached.data : null;
    if (cached && !fresh) cache.delete(symbol);
    setData(fresh); if (fresh) publish(symbol, fresh);
    const autoLoad = wasConnected();
    setConnectedBefore(fresh?.connected ?? autoLoad);
    if (fresh || !autoLoad) { setBusy(false); return; }
    setBusy(true);
    const timer = window.setTimeout(() => void load(), 400);
    return () => { window.clearTimeout(timer); request.current?.abort(); };
  }, [symbol, load]);
  const wall = (v: Readings['putFloor']) => v ? `$${v.strike.toFixed(2)} · ${v.openInterest.toLocaleString()} OI` : 'not available';
  return <section className={`moomoo-readings ${compact ? 'compact' : ''}`} aria-label={compact ? 'Option walls' : 'Moomoo stock readings'}>
    <div className="moomoo-heading"><strong>{compact ? 'OPTION WALLS' : 'MOOMOO · STOCK READINGS'}</strong><Button variant="ghost" size="sm" disabled={busy} onClick={() => void load()}>{busy ? 'Loading Moomoo…' : data ? 'Refresh Moomoo' : compact ? 'Load option walls' : 'Load Moomoo'}</Button></div>
    {data?.connected && <label className="moomoo-chart-toggle"><input type="checkbox" checked={onChart} onChange={e => { setOnChart(e.target.checked); setLevelsEnabled(e.target.checked); }} /> Show put / call / max pain lines on chart</label>}
    {!data && !busy && !connectedBefore && <p>On demand only · <a href="/moomoo" target="_blank" rel="noopener noreferrer">Connect Moomoo</a></p>}
    {data && !data.connected && <p>Moomoo is not connected or sign-in expired. <a href="/moomoo" target="_blank" rel="noopener noreferrer">Connect Moomoo</a>, then retry.</p>}
    {data?.connected && <>
      <dl><div><dt>Put floor · OI concentration</dt><dd className="text-up">{wall(data.putFloor)}</dd></div><div><dt>Call wall · OI concentration</dt><dd className="text-down">{wall(data.callWall)}</dd></div><div><dt>Max pain · nearest expiry{data.maxPain?.expiry ? ` (${data.maxPain.expiry})` : ''}</dt><dd>{data.maxPain ? `$${data.maxPain.strike.toFixed(2)}` : 'not available'}</dd></div></dl>
      {!compact && <><dl>{data.capital.map(c => <div key={c.label}><dt>{c.label} orders · net</dt><dd className={c.net !== null && c.net < 0 ? 'text-down' : 'text-up'}>{c.net === null ? 'not available' : `${c.net >= 0 ? '+' : '−'}$${(Math.abs(c.net) / 1e6).toFixed(2)}M`}</dd></div>)}<div><dt>Call / put volume · all returned expiries</dt><dd>{data.calls?.toLocaleString() ?? 'not available'} / {data.puts?.toLocaleString() ?? 'not available'}</dd></div><div><dt>Underlying IV</dt><dd>{data.iv !== null ? `${data.iv.toFixed(2)}%` : 'not available'}</dd></div></dl>{data.capitalAt && <p>Capital snapshot: {new Date(data.capitalAt).toLocaleString()}</p>}</>}
      <p>{data.expiry ? `Expiry ${data.expiry} · ${data.contractsReturned}/${data.contractsRequested} contracts with OI` : 'No eligible option contracts returned'} · fetched {new Date(data.loadedAt).toLocaleTimeString()}</p>
      <p>Nearest expiry, up to 20 strikes per side within 15% of reference price. OI is not a guaranteed floor, ceiling or target; it does not identify buyers or sellers. Max pain is a reference level, not a prediction. Bottom Buy timing and win rate are unchanged.</p>
    </>}
    {(error || data?.error) && <p role="status">{error || data?.error}</p>}
  </section>;
}
