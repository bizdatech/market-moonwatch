import { createFileRoute } from '@tanstack/react-router';
import { PriceFlowBoard } from '@/components/flow/PriceFlowBoard';
export const Route = createFileRoute('/flow')({
  head: () => ({ meta: [{ title: 'Biz x Trend — US Price Flow' }, { name: 'description', content: 'Animated price-flow board showing which US industries and stocks are rising or falling today, plus Bitcoin and Ethereum.' }, { property: 'og:title', content: 'Biz x Trend — US Price Flow' }, { property: 'og:description', content: 'See where price is flowing across US industries at a glance, with BTC and ETH.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  component: FlowPage,
});
function FlowPage() { return <PriceFlowBoard />; }
