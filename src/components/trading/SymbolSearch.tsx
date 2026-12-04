import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { searchSymbols, type AssetMode, type SymbolMatch } from '@/services/marketData';
export function SymbolSearch({ apiKey, mode = 'stocks', onSelect }: { apiKey: string; mode?: AssetMode; onSelect: (symbol: string, match?: SymbolMatch) => void }) {
  const [q, setQ] = useState(''); const [results, setResults] = useState<SymbolMatch[]>([]); const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false); const [note, setNote] = useState(''); const [active, setActive] = useState(-1);
  const wrap = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const term = q.trim(); setActive(-1);
    if (!term) { setResults([]); setNote(''); return; }
    if (mode === 'crypto') { setResults([]); setNote('Binance Crypto mode — press Enter to load pair (auto-adds USDT).'); return; }
    if (!apiKey.trim()) { setResults([]); setNote('Add a Twelve Data key in Settings for live search. Press Enter to load any symbol.'); return; }
    const abort = new AbortController();
    const t = setTimeout(async () => { setBusy(true); try { const r = await searchSymbols(term, apiKey, abort.signal); setResults(r); setNote(r.length ? '' : 'No matches. Press Enter to load it anyway.'); } catch { if (!abort.signal.aborted) setNote('Search unavailable (rate limit?). Press Enter to load.'); } finally { if (!abort.signal.aborted) setBusy(false); } }, 400);
    return () => { clearTimeout(t); abort.abort(); };
  }, [q, apiKey, mode]);
  useEffect(() => { const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close); }, []);
  const pick = (symbol: string, match?: SymbolMatch) => { onSelect(symbol, match); setQ(''); setOpen(false); };
  return <form ref={wrap} className="search-wrap" onSubmit={e => { e.preventDefault(); const m = results[active]; if (m) pick(m.symbol, m); else if (q.trim()) pick(q); }}>
    <div className="search"><Search size={14} /><input aria-label="Search ticker" role="combobox" aria-expanded={open} value={q} onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setOpen(true); }} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, results.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, -1)); } else if (e.key === 'Escape') setOpen(false); }} placeholder={mode === 'crypto' ? 'Search Binance pair…' : 'Search stock ticker…'} /><span className="text-[9px]">↵</span></div>
    {open && q.trim() && <div className="symbol-dropdown" role="listbox">
      {results.map((m, i) => <button type="button" role="option" aria-selected={i === active} key={`${m.symbol}-${m.exchange}`} className="symbol-option" onClick={() => pick(m.symbol, m)}><span className="sym">{m.symbol}</span><span className="nm">{m.name}</span><span className="ex">{m.exchange}<br />{m.type}</span></button>)}
      {busy && <div className="symbol-empty">Searching…</div>}
      {!busy && note && <div className="symbol-empty">{note}</div>}
    </div>}
  </form>;
}
