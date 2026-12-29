import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, ChartCandlestick, Check, Minus, Pause, Play, RefreshCw } from 'lucide-react';
import { MarketModeSwitch } from '@/components/trading/MarketModeSwitch';
import { MoomooReadings } from '@/components/trading/MoomooReadings';
import { Button } from '@/components/ui/button';
import { FLOW_SECTORS } from '@/lib/flowUniverse';
import { buildSeries, breadth, direction, lastPct, leaders, nearestFlowPath, unlistedTags, pctFrom, priceChecks, sectorFlow, windowSeries, type FlowPoint, type FlowSeries } from '@/lib/priceFlow';
import { startLiveRefresh } from '@/lib/liveRefresh';
import { fetchCryptoFlow, fetchFlowBoard, isUSMarketOpen } from '@/services/marketData';

const W = 1000, H = 600, X0 = 8, X1 = 640, TX = 800, ZERO = H / 2, SLOTS = 8;
const TUNNEL = { bull: 168, bear: 432 } as const;
const SECTOR_OF = new Map(FLOW_SECTORS.flatMap(s => s.symbols.map(sym => [sym, s.name] as const)));
const SHORT_OF = new Map(FLOW_SECTORS.map(s => [s.name, s.short] as const));
const fmt = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;
const WINDOWS = [{ sec: 0, label: 'Today', from: 'the session start', tag: 'SESSION START' }, { sec: 3600, label: 'Last hour', from: 'one hour ago', tag: '1 HOUR AGO' }, { sec: 900, label: 'Last 15 min', from: '15 minutes ago', tag: '15 MIN AGO' }] as const;

const n1 = (n: number) => Math.round(n * 10) / 10;

type Geo = { start: number; span: number; scale: number };
const px = (g: Geo, t: number) => X0 + Math.min(1, Math.max(0, (t - g.start) / g.span)) * (X1 - X0);
const py = (g: Geo, pct: number) => Math.min(H - 8, Math.max(8, ZERO - (pct / g.scale) * (ZERO - 26)));
function chartPath(g: Geo, s: FlowSeries) {
  let d = '';
  for (let i = 0; i < s.times.length; i++) d += `${i ? 'L' : 'M'}${n1(px(g, s.times[i] ?? 0))},${n1(py(g, s.pct[i] ?? 0))}`;
  return d;
}
/** Curve from where a stock's path ends, squeezed through its tunnel, then (for leaders) fanned out to its card. */
function connector(g: Geo, s: FlowSeries, slotY?: number) {
  const dir = direction(lastPct(s)); if (dir === 'flat') return `C${X1 + 80},${ZERO} ${W - 80},${ZERO} ${W},${ZERO}`;
  const x = px(g, s.times[s.times.length - 1] ?? 0), y = py(g, lastPct(s)), ty = TUNNEL[dir] + (y - ZERO) * 0.06;
  const mid = x + (TX - x) * 0.5;
  let d = `C${n1(mid)},${n1(y)} ${n1(mid)},${n1(ty)} ${TX},${n1(ty)}`;
  const endY = slotY ?? y;
  d += `C${TX + 90},${n1(ty)} ${W - 90},${n1(endY)} ${W},${n1(endY)}`;
  return d;
}

export function PriceFlowBoard() {
  const [series, setSeries] = useState<FlowSeries[]>([]);
  const [crypto, setCrypto] = useState<FlowSeries[]>([]);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState(''); const [live, setLive] = useState(true); const [marketOpen, setMarketOpen] = useState<boolean | null>(null);
  const [sector, setSector] = useState<string | null>(null); const [picked, setPicked] = useState<string | null>(null);
  const [win, setWin] = useState(0); const [hover, setHover] = useState<string | null>(null);
  const busy = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const hitPaths = useRef(new Map<string, FlowPoint[]>());

  const loadStocks = useCallback(async () => {
    try {
      const { rows } = await fetchFlowBoard();
      const next = rows.map(r => buildSeries(r.s, SECTOR_OF.get(r.s) ?? 'Other', r.prev, r.t, r.c)).filter((s): s is FlowSeries => s !== null);
      if (!next.length) throw new Error('empty');
      setSeries(next); setError(''); setLoadedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch { setError('The free price feed did not answer. Showing the last loaded prices — press Refresh to try again.'); }
  }, []);
  const loadCrypto = useCallback(async () => {
    const out = await Promise.all((['BTC', 'ETH'] as const).map(async c => {
      try { const { times, closes } = await fetchCryptoFlow(`${c}USDT`); return buildSeries(c, 'Crypto', closes[0] ?? 0, times, closes); } catch { return null; }
    }));
    const ok = out.filter((s): s is FlowSeries => s !== null); if (ok.length) setCrypto(ok);
  }, []);
  const refresh = useCallback(async (stocks: boolean) => {
    if (busy.current) return; busy.current = true; setLoading(true);
    try { await Promise.all([stocks ? loadStocks() : Promise.resolve(), loadCrypto()]); } finally { busy.current = false; setLoading(false); setMarketOpen(isUSMarketOpen()); }
  }, [loadStocks, loadCrypto]);
  useEffect(() => { void refresh(true); }, [refresh]);
  useEffect(() => startLiveRefresh(live ? 30 : 0, () => true, () => refresh(isUSMarketOpen())), [live, refresh]);

  const view = useMemo(() => (win ? series.map(s => windowSeries(s, win)).filter((s): s is FlowSeries => s !== null) : series), [series, win]);
  const shown = useMemo(() => (sector ? view.filter(s => s.sector === sector) : view), [view, sector]);
  const sectors = useMemo(() => sectorFlow(view), [view]);
  const stocksBySector = useMemo(() => {
    const grouped = new Map<string, FlowSeries[]>();
    for (const s of view) grouped.set(s.sector, [...(grouped.get(s.sector) ?? []), s]);
    for (const [name, stocks] of grouped) grouped.set(name, stocks.sort((a, b) => lastPct(b) - lastPct(a)));
    return grouped;
  }, [view]);
  const sessionSectors = useMemo(() => sectorFlow(series), [series]);
  const period = WINDOWS.find(w => w.sec === win) ?? WINDOWS[0];
  const sectorMax = Math.max(0.5, ...sectors.map(s => Math.abs(s.median)));
  const total = breadth(view);
  const lead = useMemo(() => leaders(shown, SLOTS), [shown]);
  const geo = useMemo<Geo>(() => {
    const start = Math.min(...shown.map(s => s.times[0] ?? Infinity)), end = Math.max(...shown.map(s => s.times[s.times.length - 1] ?? 0));
    return { start: Number.isFinite(start) ? start : 0, span: win || Math.max(6.5 * 3600, end - start), scale: Math.max(win ? 0.3 : 1, ...shown.map(s => Math.abs(lastPct(s)))) * 1.08 };
  }, [shown, win]);
  const cards = useMemo(() => [...lead.bulls, ...[...lead.bears].reverse()], [lead]);
  const compactCards = sector !== null;
  const cardRows = compactCards ? cards.length : SLOTS * 2;
  const slots = useMemo(() => {
    const m = new Map<string, number>();
    if (compactCards) cards.forEach((s, i) => m.set(s.symbol, i));
    else {
      lead.bulls.forEach((s, i) => m.set(s.symbol, i)); lead.bears.forEach((s, i) => m.set(s.symbol, SLOTS * 2 - 1 - i));
    }
    return m;
  }, [cards, compactCards, lead]);
  const slotY = (i: number) => ((i + 0.5) / Math.max(1, cardRows)) * H;
  const selected = shown.find(s => s.symbol === picked) ?? lead.bulls[0] ?? lead.bears[0] ?? shown[0];
  const full = series.find(s => s.symbol === selected?.symbol);
  const selectedSector = sessionSectors.find(s => s.sector === full?.sector);
  const checks = full ? priceChecks(full, selectedSector?.median ?? 0) : null;
  const paths = useMemo(() => new Map(shown.map(s => [s.symbol, chartPath(geo, s) + connector(geo, s, slots.has(s.symbol) ? slotY(slots.get(s.symbol) ?? 0) : undefined)] as const)), [shown, geo, slots]);
  const focus = (sym: string) => sym === hover || sym === selected?.symbol;
  const labels = useMemo(() => {
    const tags = unlistedTags(shown, SLOTS);
    return tags.map(s => {
      const group = tags.filter(t => direction(lastPct(t)) === direction(lastPct(s)));
      const i = group.indexOf(s);
      return { s, x: X1 + 14, y: direction(lastPct(s)) === 'bull' ? 38 + i * 30 : H - 38 - (group.length - 1 - i) * 30 };
    });
  }, [shown]);
  useEffect(() => {
    const next = new Map<string, FlowPoint[]>();
    svgRef.current?.querySelectorAll<SVGPathElement>('path[data-symbol]').forEach(path => {
      const length = path.getTotalLength();
      const points: FlowPoint[] = [];
      for (let i = 0; i <= 100; i++) { const p = path.getPointAtLength(length * i / 100); points.push({ x: p.x, y: p.y }); }
      next.set(path.dataset['symbol'] ?? '', points);
    });
    hitPaths.current = next;
  }, [paths]);
  const nearest = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return nearestFlowPath(hitPaths.current, { x: e.clientX - r.left, y: e.clientY - r.top }, { x: r.width / W, y: r.height / H });
  };
  const sessionDay = series.length ? new Date(Math.max(...series.map(s => s.times[s.times.length - 1] ?? 0)) * 1000).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', day: 'numeric', month: 'short' }) : '';
  const cryptoScale = Math.max(0.5, ...crypto.flatMap(s => s.pct.map(Math.abs))) * 1.1;
  const cryptoLead = crypto.length === 2 ? [...crypto].sort((a, b) => lastPct(b) - lastPct(a))[0] : undefined;

  return <main className="flow-page">
    <header className="app-header"><div className="flex items-center gap-3 min-w-0"><div className="brand-mark"><ChartCandlestick size={22} strokeWidth={2} /></div><h1 className="brand-name">Biz <span className="text-primary">x</span> Trend</h1><span className="version">v2.4</span><MarketModeSwitch mode="flow" /></div></header>

    <section className="flow-top">
      <div className="min-w-0"><h2 className="flow-title">US PRICE FLOW</h2><p className="flow-sub">Where price is moving across US industries — every stock drawn from 0% at {period.from}.</p></div>
      <div className="flow-pulse" aria-label="Market breadth"><span className="up">▲ {total.up} rising</span><span>{total.flat} flat</span><span className="down">▼ {total.down} falling</span></div>
      <div className="flow-window" role="group" aria-label="Time window">{WINDOWS.map(w => <button key={w.sec} type="button" aria-pressed={win === w.sec} className={win === w.sec ? 'active' : ''} onClick={() => setWin(w.sec)}>{w.label}</button>)}</div>
      <div className="flow-actions">
        <span className={`flow-live ${marketOpen && live ? 'on' : ''}`}>{marketOpen === null ? 'LOADING' : marketOpen ? (live ? 'LIVE' : 'PAUSED') : `LAST SESSION · ${sessionDay}`}{loadedAt ? ` · ${loadedAt}` : ''}</span>
        <Button variant="ghost" size="sm" aria-pressed={live} onClick={() => setLive(v => !v)}>{live ? <Pause size={14} /> : <Play size={14} />}{live ? 'Pause updates' : 'Resume updates'}</Button>
        <Button variant="ghost" size="sm" onClick={() => void refresh(true)} disabled={loading}><RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh</Button>
      </div>
    </section>
    {error && <p className="flow-error" role="status">{error}</p>}

    <div className="flow-grid">
      <aside className="flow-sectors" aria-label="Industries">
        <h3>INDUSTRY FLOW</h3>
        <div className="flow-sector-list">
          <button type="button" className={`flow-sector ${sector === null ? 'active' : ''}`} aria-pressed={sector === null} onClick={() => setSector(null)}><span className="name">All industries</span><span className="pct">{view.length} stocks</span></button>
          {sectors.map(s => {
            const open = sector === s.sector;
            const panelId = `flow-sector-stocks-${s.sector.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
            return <div key={s.sector} className={`flow-sector-item ${open ? 'open' : ''}`}>
              <button id={`${panelId}-button`} type="button" className={`flow-sector ${direction(s.median)} ${open ? 'active' : ''}`} aria-pressed={open} aria-expanded={open} aria-controls={panelId} onClick={() => setSector(open ? null : s.sector)}>
                <span className="name">{s.sector}</span><span className="pct">{fmt(s.median)}</span>
                <span className="bar"><i style={{ width: `${Math.max(4, (Math.abs(s.median) / sectorMax) * 100)}%` }} /></span>
                <span className="count">{s.up} up · {s.down} down</span>
              </button>
              {open && <div id={panelId} className="flow-sector-stocks" role="region" aria-label={`${s.sector} stocks`} aria-labelledby={`${panelId}-button`}>
                {(stocksBySector.get(s.sector) ?? []).every(stock => slots.has(stock.symbol)) && <p className="flow-sector-none">All movers are on the right bar</p>}
                {(stocksBySector.get(s.sector) ?? []).filter(stock => !slots.has(stock.symbol)).map(stock => {
                  const p = lastPct(stock);
                  return <button key={stock.symbol} type="button" className={`flow-sector-stock ${direction(p)} ${selected?.symbol === stock.symbol ? 'sel' : ''}`} aria-pressed={selected?.symbol === stock.symbol} onClick={() => setPicked(stock.symbol)}>
                    <span className="sym">{stock.symbol}</span><span className="price">${stock.last.toFixed(2)}</span><span className="move">{fmt(p)}</span>
                  </button>;
                })}
              </div>}
            </div>;
          })}
        </div>
      </aside>

      <section className="flow-board" aria-label="Live flow map">
        <div className="flow-map" onPointerMove={e => setHover(nearest(e))} onPointerLeave={() => setHover(null)} onPointerDown={e => { const sym = nearest(e); if (sym) setPicked(sym); }}>
          {shown.length === 0 ? <p className="flow-empty">{loading ? 'Loading today\'s price paths…' : 'No price paths to show yet.'}</p> : <>
            <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Animated price paths, flowing into the strongest risers and fallers">
              <defs><linearGradient id="flow-crowd-fade"><stop offset="0%" stopColor="white" /><stop offset="72%" stopColor="white" /><stop offset="100%" stopColor="black" /></linearGradient><mask id="flow-crowd-mask"><rect width={W} height={H} fill="url(#flow-crowd-fade)" /></mask></defs>
              <line className="flow-zero" x1={0} x2={X1 + 20} y1={ZERO} y2={ZERO} />
              <g className="flow-crowd" mask="url(#flow-crowd-mask)">{shown.filter(s => !slots.has(s.symbol)).map(s => <path key={s.symbol} data-symbol={s.symbol} className={direction(lastPct(s))} d={paths.get(s.symbol) ?? ''} />)}</g>
              <g className="flow-leaders">{shown.filter(s => slots.has(s.symbol) || focus(s.symbol)).map(s => {
                const d = paths.get(s.symbol) ?? ''; const cls = `${direction(lastPct(s))} ${focus(s.symbol) ? 'sel' : ''}`;
                return <g key={s.symbol} className={cls} onClick={() => setPicked(s.symbol)}><path data-symbol={s.symbol} className="glow" d={d} /><path className="dash" d={d} /></g>;
              })}</g>
            </svg>
            {labels.map(({ s, x, y }) => <button type="button" aria-label={`Select ${s.symbol}`} onClick={() => setPicked(s.symbol)} key={s.symbol} className={`flow-name ${direction(lastPct(s))} ${focus(s.symbol) ? 'sel' : ''}`} style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}><i />{s.symbol} <em>${s.last.toFixed(2)}</em><em>{fmt(lastPct(s))}</em></button>)}
            <span className="flow-tag bull">BULLISH · +{geo.scale.toFixed(geo.scale < 1 ? 2 : 1)}%</span><span className="flow-tag bear">BEARISH · −{geo.scale.toFixed(geo.scale < 1 ? 2 : 1)}%</span>
            <span className="flow-tag t0">{win ? period.tag : '09:30 ET'}</span><span className="flow-tag t1">{win ? 'LATEST' : '16:00 ET'}</span>
          </>}
        </div>
        <div className="flow-cards" aria-label="Strongest movers" style={{ gridTemplateRows: `repeat(${Math.max(1, cardRows)}, minmax(0, 1fr))` }}>
          {cards.map(s => { const p = lastPct(s), d = direction(p); return <button key={s.symbol} type="button" style={{ gridRow: (slots.get(s.symbol) ?? 0) + 1 }} className={`flow-card ${d} ${selected?.symbol === s.symbol ? 'sel' : ''}`} aria-pressed={selected?.symbol === s.symbol} onClick={() => setPicked(s.symbol)}><b>{s.symbol}</b><small>{SHORT_OF.get(s.sector) ?? ''}</small><span><em className="flow-card-price">${s.last.toFixed(2)}</em>{fmt(p)}</span></button>; })}
        </div>
      </section>
    </div>

    <div className="flow-bottom">
      {full && checks && <section className={`flow-detail ${direction(lastPct(full))}`} aria-label="Selected stock">
        <div className="head"><div><span className="sym">{full.symbol}</span><span className="sec">{full.sector}</span></div><Button asChild size="sm"><Link to="/" search={{ symbol: full.symbol }}>Open {full.symbol} chart <ArrowUpRight size={14} /></Link></Button></div>
        <dl><div><dt>Last price</dt><dd>${full.last.toFixed(2)}</dd></div><div><dt>From session start</dt><dd className="move">{fmt(lastPct(full))}</dd></div><div><dt>Vs yesterday's close</dt><dd>{fmt(pctFrom(full.prevClose, full.last))}</dd></div><div><dt>Industry</dt><dd>{fmt(selectedSector?.median ?? 0)}</dd></div></dl>
        <ul>{checks.checks.map(c => <li key={c.label} className={c.pass ? 'pass' : ''}>{c.pass ? <Check size={13} /> : <Minus size={13} />}{c.label}</li>)}</ul>
        <p className="note">{checks.passed} of 4 price checks agree{win ? ' — these figures cover the whole session, not only the chosen window' : ''}. Built from price only — no options or position data, and not a forecast.</p>
        <MoomooReadings key={full.symbol} symbol={full.symbol} price={full.last} />
      </section>}
      <section className="flow-crypto" aria-label="Bitcoin and Ethereum flow">
        <div className="head"><h3>BTC · ETH FLOW <small>last 24h</small></h3>{cryptoLead && <span>Leading: <b>{cryptoLead.symbol}</b></span>}</div>
        {crypto.length ? <><svg viewBox="0 0 400 120" preserveAspectRatio="none" role="img" aria-label="Bitcoin and Ethereum price paths over the last 24 hours">
          <line className="flow-zero" x1={0} x2={400} y1={60} y2={60} />
          {crypto.map(s => { const t0 = s.times[0] ?? 0, span = Math.max(1, (s.times[s.times.length - 1] ?? 1) - t0); const d = s.times.map((t, i) => `${i ? 'L' : 'M'}${n1(((t - t0) / span) * 400)},${n1(60 - ((s.pct[i] ?? 0) / cryptoScale) * 54)}`).join(''); return <g key={s.symbol} className={s.symbol.toLowerCase()}><path className="glow" d={d} /><path className="dash" d={d} /></g>; })}
        </svg>
        <div className="legend">{crypto.map(s => <Link key={s.symbol} to="/crypto" className={s.symbol.toLowerCase()}><b>{s.symbol}</b> ${s.last.toLocaleString('en-US', { maximumFractionDigits: 0 })} <span>{fmt(lastPct(s))}</span></Link>)}</div></> : <p className="flow-empty">Loading Bitcoin and Ethereum…</p>}
      </section>
    </div>
    <p className="flow-foot">Price Flow uses free Yahoo prices (5-minute steps, can lag the market slightly) and Binance for BTC/ETH. Moomoo readings load only when requested for the selected stock; quote permissions apply. The animated map and price checks remain price-only.</p>
  </main>;
}
