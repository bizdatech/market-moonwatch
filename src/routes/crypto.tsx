import { createFileRoute } from '@tanstack/react-router';
import { TradingWorkspace } from '@/components/trading/TradingWorkspace';
export const Route = createFileRoute('/crypto')({
  head: () => ({ meta: [{ title: 'Biz x Trend v2.4 — Crypto Charts' }, { name: 'description', content: 'Dedicated Binance crypto charts with independent favorites and multi-timeframe trend analysis.' }, { property: 'og:title', content: 'Biz x Trend v2.4 — Crypto Charts' }, { property: 'og:description', content: 'Binance crypto candlesticks, trend analysis, and a dedicated crypto watchlist.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  component: CryptoPage,
});
function CryptoPage() { return <TradingWorkspace key="crypto" mode="crypto" />; }
