import { createFileRoute } from '@tanstack/react-router';
import { TradingWorkspace } from '@/components/trading/TradingWorkspace';
export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'Biz x Trend v2.4 — Stock Charts' }, { name: 'description', content: 'A focused stock charting workspace with Biz zones, trend analysis, and on-demand multi-timeframe data.' }, { property: 'og:title', content: 'Biz x Trend v2.4 — Stock Charts' }, { property: 'og:description', content: 'Candlestick charts, support and resistance zones, and multi-timeframe trend analysis in one precise workspace.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  validateSearch: (search: Record<string, unknown>): { symbol?: string } => { const s = search['symbol']; return typeof s === 'string' && /^[A-Z0-9.\-]{1,12}$/.test(s) ? { symbol: s } : {}; },
  component: StockPage,
});
function StockPage() { const { symbol } = Route.useSearch(); return <TradingWorkspace key={`stocks:${symbol ?? ''}`} mode="stocks" {...(symbol ? { initialSymbol: symbol } : {})} />; }
