import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { MoomooReadings as Readings } from '@/lib/moomoo';

export function MoomooReadings({ symbol, price, compact = false }: { symbol: string; price: number; compact?: boolean }) {
  const [data, setData] = useState<Readings | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function load() {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/moomoo?json=1&s=${encodeURIComponent(symbol)}&price=${price}`, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error('request');
      setData(await response.json() as Readings);
    } catch { if (!controller.signal.aborted) setError('Moomoo did not answer. Try again.'); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  const wall = (v: Readings['putFloor']) => v ? `$${v.strike.toFixed(2)} · ${v.openInterest.toLocaleString()} OI` : 'not available';
  return <section className={`moomoo-readings ${compact ? 'compact' : ''}`} aria-label={compact ? 'Option walls' : 'Moomoo stock readings'}>
    <div className="moomoo-heading"><strong>{compact ? 'OPTION WALLS' : 'MOOMOO · STOCK READINGS'}</strong><Button variant="ghost" size="sm" disabled={busy} onClick={() => void load()}>{busy ? 'Loading Moomoo…' : data ? 'Refresh Moomoo' : compact ? 'Load option walls' : 'Load Moomoo'}</Button></div>
    {!data && !busy && <p>On demand only · <a href="/moomoo" target="_blank" rel="noopener noreferrer">Connect Moomoo</a></p>}
    {data && !data.connected && <p>Moomoo is not connected or sign-in expired. <a href="/moomoo" target="_blank" rel="noopener noreferrer">Connect Moomoo</a>, then retry.</p>}
    {data?.connected && <>
      <dl><div><dt>Put floor · OI concentration</dt><dd className="text-up">{wall(data.putFloor)}</dd></div><div><dt>Call wall · OI concentration</dt><dd className="text-down">{wall(data.callWall)}</dd></div></dl>
      {!compact && <><dl>{data.capital.map(c => <div key={c.label}><dt>{c.label} orders · net</dt><dd className={c.net !== null && c.net < 0 ? 'text-down' : 'text-up'}>{c.net === null ? 'not available' : `${c.net >= 0 ? '+' : '−'}$${(Math.abs(c.net) / 1e6).toFixed(2)}M`}</dd></div>)}<div><dt>Call / put volume · all returned expiries</dt><dd>{data.calls?.toLocaleString() ?? 'not available'} / {data.puts?.toLocaleString() ?? 'not available'}</dd></div><div><dt>Underlying IV</dt><dd>{data.iv !== null ? `${data.iv.toFixed(2)}%` : 'not available'}</dd></div></dl>{data.capitalAt && <p>Capital snapshot: {new Date(data.capitalAt).toLocaleString()}</p>}</>}
      <p>{data.expiry ? `Expiry ${data.expiry} · ${data.contractsReturned}/${data.contractsRequested} contracts with OI` : 'No eligible option contracts returned'} · fetched {new Date(data.loadedAt).toLocaleTimeString()}</p>
      <p>Nearest expiry, up to 20 strikes per side within 15% of reference price. OI is not a guaranteed floor, ceiling or target; it does not identify buyers or sellers. Bottom Buy timing and win rate are unchanged.</p>
    </>}
    {(error || data?.error) && <p role="status">{error || data?.error}</p>}
  </section>;
}