import { useCallback, useEffect, useState } from 'react';

type Mode = 'stocks' | 'crypto';
const keyFor = (mode: Mode) => `biz-trend-session-symbol-v1:${mode}`;
const valid = (symbol: string, mode: Mode) => /^[A-Z0-9.\-]{1,20}$/.test(symbol) && (mode === 'crypto' ? symbol.endsWith('USDT') : !symbol.endsWith('USDT'));

// Storage is accessed only after hydration or in a selection event.
export function useSessionTicker(mode: Mode, initialSymbol?: string) {
  const fallback = mode === 'crypto' ? 'BTCUSDT' : 'AXTI';
  const [ticker, setTicker] = useState(initialSymbol ?? fallback);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let selected = initialSymbol ?? fallback;
    try {
      const saved = sessionStorage.getItem(keyFor(mode));
      if (!initialSymbol && saved && valid(saved, mode)) selected = saved;
      if (initialSymbol && valid(initialSymbol, mode)) sessionStorage.setItem(keyFor(mode), initialSymbol);
    } catch { /* Session storage may be disabled. */ }
    setTicker(selected);
    setReady(true);
  }, [mode, initialSymbol, fallback]);
  const select = useCallback((symbol: string) => {
    setTicker(symbol);
    try { sessionStorage.setItem(keyFor(mode), symbol); } catch { /* Keep selection usable. */ }
  }, [mode]);
  return [ticker, select, ready] as const;
}