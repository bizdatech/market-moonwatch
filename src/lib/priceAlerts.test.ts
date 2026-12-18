import { describe, expect, it } from 'vitest';
import { makeAlert, isHit, splitAlerts, parseAlerts } from './priceAlerts';

describe('price alerts', () => {
  it('waits for a rise when the target is above the current price', () => {
    const a = makeAlert('SPOT', 480, 470, '1');
    expect(a.direction).toBe('above');
    expect(isHit(a, 479.99)).toBe(false);
    expect(isHit(a, 480)).toBe(true);
  });
  it('waits for a fall when the target is below the current price', () => {
    const a = makeAlert('SPOT', 450, 470, '1');
    expect(a.direction).toBe('below');
    expect(isHit(a, 450.01)).toBe(false);
    expect(isHit(a, 449)).toBe(true);
  });
  it('fires only alerts for the symbol being priced and keeps the rest', () => {
    const alerts = [makeAlert('SPOT', 480, 470, '1'), makeAlert('NVDA', 100, 90, '2'), makeAlert('SPOT', 600, 470, '3')];
    const { hit, rest } = splitAlerts(alerts, 'SPOT', 500);
    expect(hit.map(a => a.id)).toEqual(['1']);
    expect(rest.map(a => a.id)).toEqual(['2', '3']);
  });
  it('ignores damaged saved alerts', () => {
    expect(parseAlerts('not json')).toEqual([]);
    expect(parseAlerts('[{"id":"1","symbol":"SPOT","target":"x","direction":"above"}]')).toEqual([]);
  });
});
