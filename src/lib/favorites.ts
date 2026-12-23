export const QUICK_FAVORITES_LIMIT = 8;
export function quickFavorites(symbols: string[]) { return [...new Set(symbols)].slice(0, QUICK_FAVORITES_LIMIT); }
export function promoteFavorite(symbols: string[], symbol: string) { return [symbol, ...symbols.filter(s => s !== symbol)]; }
export function reorderFavorites(symbols: string[], fromSymbol: string, toSymbol: string) {
  if (fromSymbol === toSymbol) return symbols;
  const list = [...new Set(symbols)];
  const from = list.indexOf(fromSymbol);
  const to = list.indexOf(toSymbol);
  if (from === -1 || to === -1) return list;
  const [moved] = list.splice(from, 1);
  if (moved === undefined) return list;
  list.splice(to, 0, moved);
  return list;
}