import { Link } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';

const modes = [{ mode: 'stocks', to: '/', label: 'STOCKS' }, { mode: 'crypto', to: '/crypto', label: 'CRYPTO' }, { mode: 'flow', to: '/flow', label: 'FLOW' }] as const;

export function MarketModeSwitch({ mode }: { mode: 'stocks' | 'crypto' | 'flow' }) {
  const capsule = useRef<HTMLSpanElement>(null);
  const index = modes.findIndex(item => item.mode === mode);
  useEffect(() => {
    const saved = document.documentElement.dataset['marketDeparture'];
    delete document.documentElement.dataset['marketDeparture'];
    const from = saved === undefined ? index : Number(saved);
    if (!Number.isFinite(from) || from === index || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = capsule.current?.animate([
      { transform: `translateX(${(from - index) * 100}%)` },
      { transform: 'translateX(0)' },
    ], { duration: 320, easing: 'ease-in-out' });
    return () => animation?.cancel();
  }, [index]);
  return <nav className="asset-mode-switch market-nav" aria-label="Market mode">
    <span ref={capsule} className="market-nav-capsule" style={{ left: `calc(2px + ${index} * (100% - 4px) / 3)` }} aria-hidden="true" />
    {modes.map(item => <Link key={item.mode} to={item.to} aria-label={item.label} className={mode === item.mode ? 'active' : ''} activeOptions={{ exact: true }} aria-current={mode === item.mode ? 'page' : undefined} onClick={() => { document.documentElement.dataset['marketDeparture'] = String(index); }}><span className={mode === item.mode ? 'rainbow-sparkle' : ''}>{item.label}</span></Link>)}
  </nav>;
}