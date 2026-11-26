import { useMemo, useRef, useState, useEffect } from 'react';
import type { IChartApi } from 'lightweight-charts';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TradingChart } from '@/components/TradingChart';
import { bizTrendEngine, type Settings } from '@/engine/bizTrendEngine';
import { normalizeSymbol, type MarketResult, type Timeframe } from '@/services/marketData';
export function ComparisonChart({ symbol, timeframe, market, settings, error, onSymbol }: { symbol: string; timeframe: Timeframe; market: MarketResult | null; settings: Settings; error: string; onSymbol: (symbol: string) => void }) {
  const chartRef = useRef<IChartApi | null>(null);
  const [draft, setDraft] = useState(symbol);
  useEffect(() => setDraft(symbol), [symbol]);
  const engine = useMemo(() => market ? bizTrendEngine(market.bars, settings) : null, [market, settings]);
  return <section className="comparison-pane" aria-label="ETF comparison chart">
    <form className="comparison-header" onSubmit={e => { e.preventDefault(); const next = normalizeSymbol(draft); if (next) onSymbol(next); }}>
      <input aria-label="Comparison ticker" value={draft} onChange={e => setDraft(e.target.value)} maxLength={24} />
      <Button variant="ghost" size="icon" type="submit" aria-label="Load comparison ticker" title="Load comparison ticker"><ArrowRight size={14} /></Button>
      <span>{timeframe} · {market?.feed ?? 'Loading'}</span><strong>{engine?.price.toFixed(2) ?? '—'}</strong>
    </form>
    <div className="comparison-chart">{market && engine && <TradingChart bars={market.bars} engine={engine} settings={settings} chartRef={chartRef} viewKey={`${symbol}:${timeframe}`} />}{!market && <span className="comparison-empty">{error || `Loading ${symbol}…`}</span>}{market && error && <div className="error-notice" role="alert">{error}</div>}</div>
  </section>;
}
