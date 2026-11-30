export const QUICK_FAVORITES_LIMIT = 8;
export function quickFavorites(symbols: string[]) { return [...new Set(symbols)].slice(0, QUICK_FAVORITES_LIMIT); }
export function promoteFavorite(symbols: string[], symbol: string) { return [symbol, ...symbols.filter(s => s !== symbol)]; }