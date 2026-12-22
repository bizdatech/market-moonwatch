export type OptionContract = { code: string; side: 'CALL' | 'PUT'; strike: number; expiry: string };
export type OptionWall = { strike: number; openInterest: number };
export type MaxPain = { strike: number; expiry: string | null };
export type MoomooReadings = {
  symbol: string; connected: boolean; error?: string;
  capital: { label: string; net: number | null }[]; capitalAt: number | null;
  calls: number | null; puts: number | null; iv: number | null;
  expiry: string | null; putFloor: OptionWall | null; callWall: OptionWall | null;
  maxPain?: MaxPain | null;
  contractsRequested: number; contractsReturned: number; loadedAt: number;
};
export const record = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
export const numeric = (v: unknown): number | null => {
  if ((typeof v !== 'number' && typeof v !== 'string') || v === '') return null;
  const n = Number(v); return Number.isFinite(n) ? n : null;
};
/** Bound reads to the nearest expiry and 20 nearest strikes per side within 15% of reference price. */
export function selectContracts(raw: unknown, price: number, today: string): OptionContract[] {
  if (!Array.isArray(raw) || !(price > 0)) return [];
  const contracts = raw.flatMap(v => {
    const r = record(v), strike = numeric(r['strike_price']);
    const code = r['code'], side = r['option_type'], expiry = r['strike_time'];
    return typeof code === 'string' && /^US\.[A-Z0-9.]+$/.test(code) && (side === 'CALL' || side === 'PUT') && typeof expiry === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expiry) && expiry >= today && strike !== null && strike > 0 && Math.abs(strike - price) <= price * .15
      ? [{ code, side, strike, expiry } as OptionContract] : [];
  });
  const expiry = contracts.map(c => c.expiry).sort()[0];
  return (['CALL', 'PUT'] as const).flatMap(side => contracts.filter(c => c.expiry === expiry && c.side === side && (side === 'PUT' ? c.strike <= price : c.strike >= price)).sort((a, b) => Math.abs(a.strike - price) - Math.abs(b.strike - price)).slice(0, 20));
}
/** OI concentration is context, not proof of buying/selling or guaranteed support/resistance. */
export function optionWalls(contracts: OptionContract[], raw: unknown) {
  const quotes = Array.isArray(raw) ? raw.map(record) : [];
  const ranked = contracts.flatMap(c => {
    const q = quotes.find(q => q['code'] === c.code), oi = numeric(q?.['option_open_interest']);
    return oi !== null && oi > 0 ? [{ ...c, openInterest: oi }] : [];
  });
  const best = (side: 'CALL' | 'PUT'): OptionWall | null => {
    const c = ranked.filter(c => c.side === side).sort((a, b) => b.openInterest - a.openInterest)[0];
    return c ? { strike: c.strike, openInterest: c.openInterest } : null;
  };
  return { putFloor: best('PUT'), callWall: best('CALL'), contractsReturned: ranked.length };
}
/** Max pain for the nearest expiry. Moomoo documents strikes as price x 1e9; accept already-scaled values too. */
export function nearestMaxPain(raw: unknown): MaxPain | null {
  const chains = Array.isArray(raw) ? raw.map(record) : [];
  const nearest = chains
    .map(c => ({ c, days: numeric(c['left_day']) }))
    .filter(x => x.days !== null && x.days >= 0)
    .sort((a, b) => (a.days as number) - (b.days as number))[0]?.c ?? chains[0];
  const value = numeric(nearest?.['max_pain_strike']);
  if (value === null || value <= 0) return null;
  const date = nearest?.['strike_date'];
  return { strike: value >= 1e7 ? value / 1e9 : value, expiry: typeof date === 'string' || typeof date === 'number' ? String(date) : null };
}
