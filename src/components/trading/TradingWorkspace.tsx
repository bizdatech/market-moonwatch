import { signalStats, pickBest, TUNE_GRID, statsCacheKey, readStatsCache, writeStatsCache, type SignalStats, type TuneResult } from '@/engine/signalStats';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowDownToLine, ChartCandlestick, CircleHelp, Code2, Columns2, Expand, Layers3, LayoutDashboard, Minus, Plus, RefreshCw, Settings2, ShieldCheck, Star, X } from 'lucide-react';
import type { IChartApi } from 'lightweight-charts';
import { latestCandleRange } from '@/lib/chartViewport';
import { useSessionTicker } from '@/lib/useSessionTicker';
import { Button } from '@/components/ui/button';
import { TradingChart } from '@/components/TradingChart';
import { RiskDrawer } from '@/components/trading/RiskDrawer';
import type { AnalysisInput } from '@/lib/tradeoffAnalysis';
import { buildAnalysisSnapshot } from '@/lib/analysisSnapshot';
import { Panels } from '@/components/trading/Panels';
import { SettingsModal } from '@/components/trading/SettingsModal';
import { CodeDrawer, loadOverrides } from '@/components/trading/CodeDrawer';
import { ComparisonChart } from '@/components/trading/ComparisonChart';
import { LIVE_INTERVALS, LIVE_STORAGE, parseLiveInterval, startLiveRefresh, mainAutoRefreshAllowed, type LiveInterval } from '@/lib/liveRefresh';
import { FavoritesBar } from '@/components/trading/FavoritesBar';
import { SignalWatchlist } from '@/components/trading/SignalWatchlist';
import { ConfirmationBadge } from '@/components/trading/SignalBadges';
import { scanSymbol, type ScanResult } from '@/lib/scan';
import { QuotaBadge } from '@/components/trading/QuotaBadge';
import { SymbolSearch } from '@/components/trading/SymbolSearch';
import { PriceAlerts } from '@/components/trading/PriceAlerts';
import { bizTrendEngine, defaultSettings, type Settings } from '@/engine/bizTrendEngine';
import { getApiKeys, saveApiKeys, type ApiKeys } from '@/lib/apiKeys';
import { fetchHybrid, fetchHybridMTF, ETF_PAIRS, isLeveragedETF, isUSMarketOpen, normalizeSymbol, TIMEFRAMES, type AssetMode, type MarketResult, type SymbolMatch, type Timeframe } from '@/services/marketData';
const DEFAULT_WATCHLIST = ['AXTI', 'SPCX', 'INTC', 'AMAT', 'SOFI', 'APP', 'NVDA', 'QQQ', 'BTCUSDT'];
const names: Record<string, string> = { AXTI: 'AXT, Inc.', SPCX: 'The SPAC and New Issue ETF', INTC: 'Intel Corporation', AMAT: 'Applied Materials, Inc.', SOFI: 'SoFi Technologies, Inc.', APP: 'AppLovin Corporation', NVDA: 'NVIDIA Corporation', QQQ: 'Invesco QQQ Trust', BTCUSDT: 'Bitcoin / Tether' };
const STORAGE = 'biz_trend_settings_v24';
const WATCH_STORAGE = 'biz-trend-watchlist-v1';
const META_STORAGE = 'biz-trend-symbol-meta-v1';
type Meta = { name: string; exchange: string };
export function TradingWorkspace({ mode, initialSymbol }: { mode: AssetMode; initialSymbol?: string }) {
  const navigate = useNavigate();
  const defaults = mode === 'crypto' ? ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'] : DEFAULT_WATCHLIST.filter(s => !s.endsWith('USDT'));
  const watchStorage = mode === 'crypto' ? 'biz-trend-crypto-watchlist-v1' : WATCH_STORAGE;
  const [ticker, setTicker, selectionReady] = useSessionTicker(mode, initialSymbol); const [watchlist, setWatchlist] = useState<string[]>(defaults); const [meta, setMeta] = useState<Record<string, Meta>>({}); const [marketOpen, setMarketOpen] = useState<boolean | null>(null); const [timeframe, setTimeframe] = useState<Timeframe>('1D');
  const [settings, setSettings] = useState<Settings>(defaultSettings); const settingsRef = useRef(settings); const [keys, setKeys] = useState<ApiKeys>({ alpacaId: '', alpacaSecret: '', twelve: '' }); const keysRef = useRef(keys); useEffect(() => { const k = getApiKeys(); keysRef.current = k; setKeys(k); }, []);
  const [codeOpen, setCodeOpen] = useState(false);
  const [scan, setScan] = useState<ScanResult | null>(null); const [scanTick, setScanTick] = useState(0);
  const getFullKeys = useCallback((): ApiKeys => ({ ...keysRef.current, twelve: keysRef.current.twelve || settingsRef.current.apiKey }), []);
  const [interval, setLiveInterval] = useState<LiveInterval>(15);
  const [visible, setVisible] = useState(true);
  const [split, setSplit] = useState(false);
  const [comparisonSymbol, setComparisonSymbol] = useState('AXTL');
  const [comparisonMarket, setComparisonMarket] = useState<MarketResult | null>(null);
  const [comparisonError, setComparisonError] = useState('');
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const comparisonController = useRef<AbortController | null>(null);
  const mainBusy = useRef(false); const comparisonBusy = useRef(false);
  const [open, setOpen] = useState(false); const [loading, setLoading] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const viewKey = `${mode}:${ticker}:${timeframe}`;
  const [loaded, setLoaded] = useState<{ key: string; result: MarketResult } | null>(null);
  const market: MarketResult = loaded?.key === viewKey ? loaded.result : { bars: [], source: 'demo', loadedAt: 0 };
  const [mtf, setMtf] = useState<Partial<Record<Timeframe, { trend: string; distance: number; loadedAt: number }>>>({}); const [mtfLoading, setMtfLoading] = useState(false); const mtfRequest = useRef(0);
  const [lastLoaded, setLastLoaded] = useState(''); const [storageError, setStorageError] = useState('');
  const controller = useRef<AbortController | null>(null); const chartRef = useRef<IChartApi | null>(null);
  useEffect(() => { try { setLiveInterval(parseLiveInterval(localStorage.getItem(LIVE_STORAGE))); } catch { /* defaults */ } const overrides = loadOverrides(); settingsRef.current = { ...settingsRef.current, ...overrides }; setSettings(settingsRef.current); const onVisibility = () => setVisible(document.visibilityState === 'visible'); onVisibility(); document.addEventListener('visibilitychange', onVisibility); return () => document.removeEventListener('visibilitychange', onVisibility); }, []);
  useEffect(() => { try { const stored = localStorage.getItem(STORAGE); if (stored) { const parsed = JSON.parse(stored) as Partial<Settings>; const next = { ...defaultSettings, ...parsed, ...loadOverrides() }; settingsRef.current = next; setSettings(next); } } catch { setStorageError('Device storage is unavailable. Settings will last for this session.'); } try { const w = localStorage.getItem(watchStorage); if (w) { const list = JSON.parse(w); if (Array.isArray(list)) setWatchlist(list.filter((x): x is string => typeof x === 'string' && (mode === 'crypto' ? x.endsWith('USDT') : !x.endsWith('USDT')))); } const m = localStorage.getItem(META_STORAGE); if (m) setMeta(JSON.parse(m)); } catch { /* ignore */ } }, []);
  useEffect(() => { const tick = () => setMarketOpen(isUSMarketOpen()); tick(); const id = setInterval(tick, 60000); return () => clearInterval(id); }, []);
  const persistWatch = (list: string[]) => { setWatchlist(list); try { localStorage.setItem(watchStorage, JSON.stringify(list)); } catch { /* ignore */ } };
  const pinned = watchlist.includes(ticker);
  const togglePin = () => persistWatch(pinned ? watchlist.filter(s => s !== ticker) : [...watchlist, ticker]);
  const load = useCallback(async (quiet = false) => {
    if (!selectionReady) return;
    if (quiet && mainBusy.current) return;
    mainBusy.current = true;
    controller.current?.abort(); const abort = new AbortController(); controller.current = abort;
    if (!quiet) { setLoading(true); setNotice(''); } setError('');
    try { const result = await fetchHybrid(ticker, timeframe, { ...keysRef.current, twelve: keysRef.current.twelve || settingsRef.current.apiKey }, { force: true, signal: abort.signal, allowTwelve: !quiet, mode }); if (abort.signal.aborted) return; setLoaded({ key: `${mode}:${ticker}:${timeframe}`, result }); setNotice(result.notice ?? ''); setLastLoaded(new Date(result.loadedAt).toLocaleTimeString('en-GB', { hour12: false })); }
    catch (e) { if (!abort.signal.aborted) { setError(e instanceof Error ? e.message : 'Unable to load market data.'); } }
    finally { if (!abort.signal.aborted) { mainBusy.current = false; setLoading(false); } }
  }, [ticker, timeframe, mode, selectionReady]);
  useEffect(() => { void load(); setMtf({}); mtfRequest.current++; setMtfLoading(false); return () => controller.current?.abort(); }, [load]);
  const loadComparison = useCallback(async (quiet = false) => {
    if (!split || (quiet && comparisonBusy.current)) return;
    comparisonController.current?.abort(); const abort = new AbortController(); comparisonController.current = abort;
    comparisonBusy.current = true; setComparisonLoading(true); setComparisonError('');
    try { const result = await fetchHybrid(comparisonSymbol, timeframe, { ...keysRef.current, twelve: keysRef.current.twelve || settingsRef.current.apiKey }, { force: true, signal: abort.signal }); if (!abort.signal.aborted) setComparisonMarket(result); }
    catch (e) { if (!abort.signal.aborted) setComparisonError(e instanceof Error ? e.message : 'Unable to load comparison.'); }
    finally { if (!abort.signal.aborted) { comparisonBusy.current = false; setComparisonLoading(false); } }
  }, [split, comparisonSymbol, timeframe]);
  useEffect(() => { setComparisonMarket(null); void loadComparison(); return () => comparisonController.current?.abort(); }, [loadComparison]);
  const liveState = useRef({ ticker, market, load });
  useEffect(() => { liveState.current = { ticker, market, load }; });
  useEffect(() => startLiveRefresh(interval,
    () => { const s = liveState.current; return mainAutoRefreshAllowed(s.ticker, s.market.feed); },
    async () => { await liveState.current.load(true); }), [interval]);
  useEffect(() => { if (!selectionReady) return; const abort = new AbortController(); setScan(null); scanSymbol(ticker, getFullKeys(), settingsRef.current, { signal: abort.signal, force: scanTick > 0, mode }).then(r => { if (!abort.signal.aborted) setScan(r); }).catch(() => { /* badge stays empty */ }); return () => abort.abort(); }, [ticker, scanTick, getFullKeys, mode, selectionReady]);
  const refresh = () => { statsForce.current = true; setScanTick(t => t + 1); return load(); };
  const chooseInterval = (value: LiveInterval) => { setLiveInterval(value); try { localStorage.setItem(LIVE_STORAGE, String(value)); } catch { setStorageError('Live interval could not be saved on this device.'); } };
  const canLive = mainAutoRefreshAllowed(ticker, market.feed);
  const liveStatus = !interval ? 'LIVE OFF' : !visible ? 'PAUSED • Tab Hidden' : isLeveragedETF(ticker) || market.source === 'twelve' ? 'MANUAL • Refresh to update' : !canLive ? 'PAUSED • Market Closed' : market.source === 'demo' ? 'DEMO • ' + interval + 's' : 'LIVE • ' + interval + 's';
  const paired = mode === 'crypto' ? [] : ETF_PAIRS[ticker] ?? Object.entries(ETF_PAIRS).filter(([, etfs]) => etfs.includes(ticker)).map(([stock]) => stock);
  const openComparison = (symbol: string) => { setComparisonSymbol(symbol); setSplit(true); };
  const engine = useMemo(() => bizTrendEngine(market.bars, settings), [market.bars, settings]);
  const [stats, setStats] = useState<SignalStats | undefined>(); const statsForce = useRef(false);
  useEffect(() => { if (!engine || !market.bars.length || market.source === 'demo') { setStats(undefined); return; } const key = statsCacheKey(viewKey, settings.pivLen, settings.bandMult); const cached = statsForce.current ? null : readStatsCache(key); if (cached) { setStats(cached); return; } statsForce.current = false; const next = signalStats(market.bars, engine.signals, settings.pivLen); writeStatsCache(key, next); setStats(next); }, [viewKey, settings.pivLen, settings.bandMult, market.loadedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tune, setTune] = useState<TuneResult | null | 'busy' | 'none'>(null);
  useEffect(() => setTune(null), [viewKey]);
  const runTune = () => { setTune('busy'); setTimeout(() => { const bars = market.bars; const r = pickBest(TUNE_GRID, c => { const s = { ...settingsRef.current, ...c }; const e = bizTrendEngine(bars, s); return signalStats(bars, e?.signals ?? [], c.pivLen); }); setTune(r ?? 'none'); }, 30); };
  const [riskOpen, setRiskOpen] = useState(false);
  const [riskContext, setRiskContext] = useState<Omit<AnalysisInput, 'model' | 'question'> | null>(null);
  const openRisk = () => {
    const first = market.bars[0]; const lastBar = market.bars.at(-1);
    if (!stats || !first || !lastBar || market.source === 'demo') return;
    setCodeOpen(false);
    setRiskContext({ symbol: ticker, timeframe, stats, snapshot: buildAnalysisSnapshot(engine, scan, market.bars, timeframe, settings.pivLen), current: { pivLen: settings.pivLen, bandMult: settings.bandMult }, tune: typeof tune === 'object' ? tune : null, history: { from: new Date(first.time * 1000).toISOString(), to: new Date(lastBar.time * 1000).toISOString(), bars: market.bars.length, statsDay: new Date().toISOString().slice(0, 10) } });
    setRiskOpen(true);
  };
  const last = market.bars.at(-1);
  const save = (next: Settings) => { setSettings(next); settingsRef.current = next; try { localStorage.setItem(STORAGE, JSON.stringify(next)); } catch { setStorageError('Settings could not be saved on this device.'); } };
  const switchMode = (next: AssetMode) => { if (next !== mode) void navigate({ to: next === 'crypto' ? '/crypto' : '/' }); };
  const loadMtf = async () => { const id = ++mtfRequest.current; setMtfLoading(true); try { const result = await fetchHybridMTF(ticker, { ...keysRef.current, twelve: keysRef.current.twelve || settingsRef.current.apiKey }, mode); if (id !== mtfRequest.current) return; setMtf(Object.fromEntries(TIMEFRAMES.map(tf => [tf, (() => { const e = bizTrendEngine(result[tf].bars, settingsRef.current); return { trend: e?.trend ?? '—', distance: e && e.midLast ? (e.price - e.midLast) / e.midLast * 100 : 0, loadedAt: result[tf].loadedAt }; })()]))); } catch (e) { if (id === mtfRequest.current) setError(e instanceof Error ? e.message : 'Unable to load MTF data.'); } finally { if (id === mtfRequest.current) setMtfLoading(false); } };
  const selectTicker = (value: string, match?: SymbolMatch) => {
    const symbol = normalizeSymbol(value); if (!symbol) return;
    if (mode === 'stocks' && symbol.endsWith('USDT')) { void navigate({ to: '/crypto' }); return; }
    const selected = mode === 'crypto' && !symbol.endsWith('USDT') ? `${symbol}USDT` : symbol;
    if (match) setMeta(prev => { const next = { ...prev, [symbol]: { name: match.name, exchange: match.exchange } }; try { localStorage.setItem(META_STORAGE, JSON.stringify(next)); } catch { /* ignore */ } return next; });
    setTicker(selected);
  };
  const isCryptoView = mode === 'crypto' || ticker.endsWith('USDT');
  const exchange = isCryptoView ? 'BINANCE' : meta[ticker]?.exchange?.toUpperCase() || 'US';
  const zoom = (factor: number) => { const chart = chartRef.current; const range = chart?.timeScale().getVisibleLogicalRange(); if (!chart || !range) return; const middle = (range.from + range.to) / 2; const half = (range.to - range.from) / 2 * factor; chart.timeScale().setVisibleLogicalRange({ from: middle - half, to: middle + half }); };
  return <main className="workspace">
    <header className="app-header"><div className="flex items-center gap-3 min-w-0"><div className="brand-mark"><ChartCandlestick size={22} strokeWidth={2} /></div><h1 className="brand-name">Biz <span className="text-primary">x</span> Trend</h1><span className="version">v2.4</span><div className="asset-mode-switch" role="group" aria-label="Market mode"><Button variant="ghost" type="button" className={mode === 'stocks' ? 'active' : ''} aria-pressed={mode === 'stocks'} onClick={() => switchMode('stocks')}><span className={mode === 'stocks' ? 'rainbow-sparkle' : ''}>STOCKS</span></Button><Button variant="ghost" type="button" className={mode === 'crypto' ? 'active' : ''} aria-pressed={mode === 'crypto'} onClick={() => switchMode('crypto')}><span className={mode === 'crypto' ? 'rainbow-sparkle' : ''}>CRYPTO</span></Button><Button variant="ghost" type="button" title="US Price Flow board" onClick={() => void navigate({ to: '/flow' })}>FLOW</Button></div></div><div className="flex items-center gap-5"><span className="header-meta flex items-center gap-2 text-[10px] text-muted-foreground"><ShieldCheck size={13} /> YOUR EDGE. IN EVERY TIMEFRAME.</span><span className="header-meta h-5 w-px bg-border" /><Button variant="ghost" size="sm" title="AI Risk Analysis" aria-label="AI Risk Analysis" onClick={openRisk} disabled={!stats || loading}><ShieldCheck size={16} /><span className="pine-text">AI Risk</span></Button><Button variant={codeOpen ? "secondary" : "ghost"} size="sm" aria-label="Pine / Code" aria-expanded={codeOpen} title="Pine / Code" onClick={() => setCodeOpen(v => !v)}><Code2 size={16} /><span className="pine-text">Pine / Code</span></Button><Button variant="ghost" size="sm" aria-label="Open settings" title="Workspace settings" onClick={() => setOpen(true)}><Settings2 size={16} /><span className="pine-text">Settings</span></Button></div></header>
    <nav className="toolbar" aria-label="Market controls"><SymbolSearch apiKey={keys.twelve || settings.apiKey} mode={mode} onSelect={selectTicker} /><FavoritesBar symbols={watchlist} ticker={ticker} onSelect={selectTicker} onChange={persistWatch} /><div className="divider" /><div className="timeframes" aria-label="Timeframe">{TIMEFRAMES.map(tf => <Button key={tf} variant={timeframe === tf ? 'secondary' : 'ghost'} size="sm" aria-pressed={timeframe === tf} onClick={() => setTimeframe(tf)}>{tf}</Button>)}</div><div className="toolbar-actions flex items-center gap-1">{mode === 'stocks' && marketOpen !== null && <span className={`session-badge ${marketOpen ? 'open' : ''}`} title={marketOpen ? 'US regular session (9:30 AM – 4:00 PM ET). Twelve Data Free candles are updating.' : 'Outside US regular hours. Twelve Data Free updates during regular US market hours (9:30 AM – 4:00 PM ET = 10:30 PM – 5:00 AM MYT), so you are seeing the last RTH data.'}><i className="dot" /><span className="session-text">{marketOpen ? 'US Market Open' : 'Market Closed (RTH Data)'}</span></span>}<Button variant="ghost" size="sm" onClick={() => void refresh()} disabled={loading} title="Refresh market data"><RefreshCw size={13} className={loading ? 'animate-spin' : ''} /><span className="refresh-text">Refresh</span></Button><div className="live-controls" role="group" aria-label="Live refresh interval">{LIVE_INTERVALS.map(value => <Button key={value} variant={interval === value ? "secondary" : "ghost"} size="sm" aria-pressed={interval === value} onClick={() => chooseInterval(value)}>{value ? `${value}s` : "OFF"}</Button>)}</div><span role="status" className={`live-badge ${interval && visible && canLive && market.source !== "demo" ? "active" : ""}`}><i />{liveStatus}</span><Button variant="outline" size="sm" onClick={() => void loadMtf()} disabled={mtfLoading || loading} title="Load 15m, 1H, 2H, 3H, 4H and 1D snapshots"><Layers3 size={13} />{mtfLoading ? 'Loading' : 'MTF Load'}</Button></div></nav>
    <section className="market-header"><div className="flex items-center gap-5"><div><div className="mb-1 flex items-center gap-2"><h2 className="text-base font-bold">{ticker}</h2><span className="rounded border px-1.5 py-0.5 font-mono text-[8px] text-muted-foreground">{exchange}</span><Button variant="ghost" size="icon" className="h-6 w-6" aria-label={pinned ? `Unpin ${ticker}` : `Pin ${ticker} to watchlist`} title={pinned ? 'Remove from watchlist' : 'Add to watchlist'} aria-pressed={pinned} onClick={togglePin}><Star size={13} className={pinned ? 'fill-current text-gold' : 'text-muted-foreground'} /></Button><PriceAlerts symbol={ticker} price={market.source === 'demo' ? null : engine?.price ?? null} /></div><div className="market-sub">{meta[ticker]?.name || names[ticker] || ticker} · {timeframe} · {isCryptoView ? 'USDT' : 'USD'}</div></div><div className="h-9 w-px bg-border" /><div><div className="market-price">{engine?.price.toFixed(2) ?? '—'} <span className="text-xs text-muted-foreground">{isCryptoView ? 'USDT' : 'USD'}</span></div><div className={`mt-1 font-mono text-[10px] ${engine && engine.change < 0 ? 'text-down' : 'text-up'}`}>{engine ? `${engine.change >= 0 ? '+' : ''}${(engine.price - (market.bars.at(-2)?.close ?? engine.price)).toFixed(2)} (${engine.change >= 0 ? '+' : ''}${engine.change.toFixed(2)}%)` : 'Waiting for data'}</div></div><div title="Multi-timeframe confirmation: Daily+4H up, 1h Smart Money In or Bottom Buy, price above or reclaimed VWAP"><ConfirmationBadge conf={scan?.conf ?? null} vwap={scan?.vwap.vwap ?? null} /></div><div className="market-ohlc flex gap-3 self-end pb-1 font-mono text-[9px] text-muted-foreground">{last && [['O', last.open], ['H', last.high], ['L', last.low], ['C', last.close]].map(([label, val]) => <span key={label}>{label} <span className="text-foreground">{Number(val).toFixed(2)}</span></span>)}</div></div><div className="flex flex-wrap items-center gap-3">{market.source === 'demo' && !error && <Button variant="ghost" className="demo-badge" onClick={() => setOpen(true)}><span className="h-1.5 w-1.5 rounded-full bg-gold" />Demo Data — Add Free Twelve Data Key in Settings</Button>}<Button variant={settings.dashboard ? 'secondary' : 'ghost'} size="sm" title="Show or hide dashboard" aria-pressed={settings.dashboard} onClick={() => save({ ...settings, dashboard: !settings.dashboard })}><LayoutDashboard size={13} />Dashboard</Button>{mode === 'stocks' && <Button variant={split ? "secondary" : "ghost"} size="sm" aria-pressed={split} onClick={() => { if (!split) setComparisonSymbol(paired[0] ?? "QQQ"); setSplit(v => !v); }}><Columns2 size={13} />Split ETF View</Button>}{paired.map(symbol => <Button key={symbol} variant="outline" size="sm" onClick={() => openComparison(symbol)}>Compare ETF: {symbol}</Button>)}</div></section>
    <div className={`chart-layout ${split ? "split" : ""}`}><aside className="workspace-sidebar" aria-label="Watchlist and AI analysis"><div hidden={riskOpen}><SignalWatchlist mode={mode} active={ticker} onSelect={selectTicker} getKeys={getFullKeys} settings={settings} /></div><RiskDrawer key={JSON.stringify(riskContext)} open={riskOpen} onOpenChange={setRiskOpen} context={riskContext} /></aside><section className="chart-workspace"><TradingChart bars={market.bars} engine={engine} settings={settings} chartRef={chartRef} viewKey={`${mode}:${ticker}:${timeframe}`} /><div className="chart-legend"><span className="text-muted-foreground">{ticker} · {timeframe}</span>{settings.ema && <><span className="text-gold"><i className="legend-dot" />EMA {settings.emaFast}</span><span className="text-muted-foreground"><i className="legend-dot" />EMA {settings.emaSlow}</span><span className="text-muted-foreground"><i className="legend-dot" />EMA {settings.emaLong}</span></>}{settings.trendlines && <><span className="text-down"><i className="legend-dot" />TREND mid</span><span className="text-primary"><i className="legend-dot" />ATR bands</span></>}{settings.vwap && <span style={{ color: '#38bdf8' }} title="Session VWAP, resets each US trading day (intraday timeframes only)"><i className="legend-dot" />VWAP</span>}{settings.labels && <span className="legend-help" title="BUY/SELL arrows: close crosses the TREND levels. Bottom Buy / Top Sell: confirmed pivot low / high outside the ATR bands, known 5 bars late. Smart Money In / Out: volume above 2x average on an up / down candle.">BUY ▲ SELL ▼ · Bottom Buy · Top Sell · Smart Money In/Out</span>}{settings.fibonacci && <span className="text-gold"><i className="legend-dot" />Auto Fib</span>}{settings.zones && <span className="text-up"><i className="legend-dot" />Biz zones</span>}</div>{(error || storageError) && <div className="error-notice flex items-start gap-3" role="alert"><span>{error || storageError}</span><Button variant="ghost" size="icon" className="h-5 w-5" aria-label="Dismiss notice" onClick={() => { setError(''); setStorageError(''); }}><X /></Button></div>}{!error && notice && <div className="fallback-notice flex items-center gap-2" role="status"><span>{notice}</span><Button variant="ghost" size="icon" className="h-5 w-5" aria-label="Dismiss fallback notice" onClick={() => setNotice('')}><X /></Button></div>}{engine && <Panels symbol={mode === 'stocks' ? ticker : undefined} engine={engine} settings={settings} mtf={mtf} mtfLoading={mtfLoading} stats={stats} tune={tune} current={{ pivLen: settings.pivLen, bandMult: settings.bandMult }} onTune={runTune} onAnalyze={openRisk} onApplyTune={t => { save({ ...settings, pivLen: t.pivLen, bandMult: t.bandMult }); setTune(null); }} />}<div className="floating-panel chart-tools"><Button variant="ghost" size="icon" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(1.25)}><Minus size={14} /></Button><Button variant="ghost" size="icon" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(.8)}><Plus size={14} /></Button><span className="mx-1 my-1 w-px bg-border" /><Button variant="ghost" size="icon" aria-label="Fit chart" title="Fit all candles" onClick={() => chartRef.current?.timeScale().fitContent()}><Expand size={13} /></Button><Button variant="ghost" size="icon" aria-label="Latest candles" title="Go to latest candles" onClick={() => { const chart = chartRef.current; if (chart && market.bars.length) { chart.priceScale("right").applyOptions({ autoScale: true }); chart.timeScale().setVisibleLogicalRange(latestCandleRange(market.bars.length)); } }}><ArrowDownToLine size={14} /></Button></div></section>
    {split && <ComparisonChart symbol={comparisonSymbol} timeframe={timeframe} market={comparisonMarket} settings={settings} error={comparisonError} onSymbol={setComparisonSymbol} loading={comparisonLoading} onRefresh={() => void loadComparison()} />}</div>
    <div className="quota-strip"><QuotaBadge /></div><footer className="status-bar"><div><span className="status-dot" />{loading ? 'LOADING MARKET DATA' : (market.feed ?? (market.source === 'demo' ? 'Demo' : market.source)).toUpperCase()}<span className="mx-3 text-border">|</span>{market.bars.length} BARS<span className="status-extra"><span className="mx-3 text-border">|</span>{liveStatus}</span></div><div className="flex items-center gap-4"><span className="status-extra flex items-center gap-1"><Activity size={10} />Placeholder engine · Not financial advice</span><span>{lastLoaded ? `UPDATED ${lastLoaded}` : 'READY'}</span><CircleHelp size={11} className="status-extra" /></div></footer>
    <CodeDrawer open={codeOpen} onClose={() => setCodeOpen(false)} settings={settings} onApply={overrides => save({ ...settings, ...overrides })} />
    <SettingsModal open={open} onOpenChange={setOpen} settings={settings} keys={keys} onSave={(next, k) => { saveApiKeys(k); keysRef.current = k; setKeys(k); save(next); void refresh(); }} onResetWatchlist={() => persistWatch(defaults)} />
  </main>;
}
