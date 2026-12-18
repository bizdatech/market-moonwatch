export type PriceAlert = { id: string; symbol: string; target: number; direction: 'above' | 'below' };
export const ALERTS_STORAGE = 'biz-trend-price-alerts-v1';

/** Direction is fixed when the alert is created: a target at or above the current price waits for a rise, otherwise for a fall. */
export function makeAlert(symbol: string, target: number, price: number, id: string): PriceAlert {
  return { id, symbol, target, direction: target >= price ? 'above' : 'below' };
}
export function isHit(alert: PriceAlert, price: number) {
  return alert.direction === 'above' ? price >= alert.target : price <= alert.target;
}
/** Only alerts for the symbol whose price is known can fire; every other alert is kept untouched. */
export function splitAlerts(alerts: PriceAlert[], symbol: string, price: number) {
  const hit: PriceAlert[] = []; const rest: PriceAlert[] = [];
  for (const a of alerts) (a.symbol === symbol && isHit(a, price) ? hit : rest).push(a);
  return { hit, rest };
}
export function parseAlerts(raw: string | null): PriceAlert[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter((a): a is PriceAlert => !!a && typeof a === 'object' && typeof (a as PriceAlert).id === 'string' && typeof (a as PriceAlert).symbol === 'string' && Number.isFinite((a as PriceAlert).target) && ((a as PriceAlert).direction === 'above' || (a as PriceAlert).direction === 'below'));
  } catch { return []; }
}
