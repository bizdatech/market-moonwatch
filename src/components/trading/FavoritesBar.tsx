import { useRef, useState, type DragEvent } from 'react';
import { Star, X, ArrowUpToLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger } from '@/components/ui/sheet';
import { quickFavorites, promoteFavorite, reorderFavorites } from '@/lib/favorites';
export function FavoritesBar({ symbols, ticker, onSelect, onChange }: { symbols: string[]; ticker: string; onSelect: (symbol: string) => void; onChange: (symbols: string[]) => void }) {
  const dragRef = useRef<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const remove = (symbol: string) => onChange(symbols.filter(s => s !== symbol));
  const clearDrag = () => { dragRef.current = null; setDragged(null); setOver(null); };
  const onDragStart = (e: DragEvent<HTMLSpanElement>, symbol: string) => {
    if ((e.target as HTMLElement).closest('.favorite-remove')) { e.preventDefault(); return; }
    dragRef.current = symbol;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', symbol);
    setDragged(symbol);
  };
  const onDragOver = (e: DragEvent<HTMLSpanElement>, symbol: string) => {
    if (!dragRef.current || dragRef.current === symbol) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (over !== symbol) setOver(symbol);
  };
  const onDragLeave = (e: DragEvent<HTMLSpanElement>, symbol: string) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null) && over === symbol) setOver(null);
  };
  const onDrop = (e: DragEvent<HTMLSpanElement>, symbol: string) => {
    e.preventDefault();
    const from = dragRef.current || e.dataTransfer.getData('text/plain');
    if (from && from !== symbol) onChange(reorderFavorites(symbols, from, symbol));
    clearDrag();
  };
  return <div className="favorites-bar"><div className="watchlist" aria-label="Quick favorites">{quickFavorites(symbols).map(symbol => <span key={symbol} draggable className={`pill${dragged === symbol ? ' dragging' : ''}${over === symbol && dragged !== symbol ? ' drag-over' : ''}`} onDragStart={e => onDragStart(e, symbol)} onDragOver={e => onDragOver(e, symbol)} onDragLeave={e => onDragLeave(e, symbol)} onDrop={e => onDrop(e, symbol)} onDragEnd={clearDrag}>
    <Button size="sm" variant={ticker === symbol ? 'terminal' : 'ghost'} aria-pressed={ticker === symbol} onClick={() => onSelect(symbol)}>{symbol}</Button>
    <Button variant="ghost" size="icon" draggable={false} className="favorite-remove" aria-label={`Remove ${symbol} from favorites`} title={`Remove ${symbol}`} onClick={() => remove(symbol)}><X size={12} /></Button>
  </span>)}</div><Sheet><SheetTrigger asChild><Button variant="outline" size="sm" title="All favorites"><Star size={13} />Favorites ({symbols.length})</Button></SheetTrigger><SheetContent className="favorites-drawer"><SheetHeader><SheetTitle>Favorites</SheetTitle><SheetDescription>{symbols.length} saved · 8 quick slots</SheetDescription></SheetHeader><div className="favorite-list">{symbols.map((symbol, i) => <div key={symbol} className="favorite-row"><Button variant={symbol === ticker ? 'terminal' : 'ghost'} onClick={() => onSelect(symbol)}>{symbol}</Button><span className="text-muted-foreground">{i < 8 ? `Quick ${i + 1}` : 'Saved'}</span><Button variant="ghost" size="icon" title="Move to first quick slot" aria-label={`Move ${symbol} to quick favorites`} onClick={() => onChange(promoteFavorite(symbols, symbol))}><ArrowUpToLine size={14} /></Button><Button variant="ghost" size="icon" title="Remove favorite" aria-label={`Delete favorite ${symbol}`} onClick={() => remove(symbol)}><X size={14} /></Button></div>)}{!symbols.length && <span className="text-muted-foreground">No saved favorites</span>}</div></SheetContent></Sheet></div>;
}