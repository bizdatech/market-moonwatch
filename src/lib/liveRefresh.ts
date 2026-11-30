import { isLeveragedETF, liveAllowed, type Feed } from '@/services/marketData';
export function mainAutoRefreshAllowed(symbol: string, feed: Feed | undefined, now = new Date()) {
  return !isLeveragedETF(symbol) && feed !== 'Demo' && !feed?.startsWith('Twelve Data') && liveAllowed(symbol, feed, now);
}
export const LIVE_INTERVALS = [0, 5, 15, 30] as const;
export type LiveInterval = typeof LIVE_INTERVALS[number];
export const LIVE_STORAGE = 'biz_live_interval';
export function parseLiveInterval(value: string | null): LiveInterval {
  const n = value === null ? 15 : Number(value);
  return LIVE_INTERVALS.find(interval => interval === n) ?? 15;
}
/** One timer, no overlap; visibility return refreshes once when live is permitted. */
export function startLiveRefresh(interval: LiveInterval, allowed: () => boolean, refresh: () => Promise<void>, visibility: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> = document) {
  if (!interval) return () => {};
  let pending = false; let disposed = false;
  const tick = async () => {
    if (disposed || pending || visibility.visibilityState === 'hidden' || !allowed()) return;
    pending = true;
    try { await refresh(); } finally { pending = false; }
  };
  const timer = setInterval(() => { void tick(); }, interval * 1000);
  const onVisibility = () => { if (visibility.visibilityState === 'visible') void tick(); };
  visibility.addEventListener('visibilitychange', onVisibility);
  return () => { disposed = true; clearInterval(timer); visibility.removeEventListener('visibilitychange', onVisibility); };
}
