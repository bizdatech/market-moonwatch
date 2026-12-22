import { afterEach, expect, it, vi } from 'vitest';
import { loadMoomooReadings } from './moomoo.server';
afterEach(() => vi.unstubAllGlobals());
it('normalizes provider data, bounds reads and excludes credentials', async () => {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const fetcher = vi.fn(async (url: string) => {
    const data = url.includes('capital-distribution') ? { capital_in_super: 100, capital_out_super: 30 }
      : url.includes('option-chain-statistic') ? { items: [{ call_volume: '10', put_volume: '20' }] }
      : url.includes('option-chain?') ? { option_chain: [{ code: 'US.TESTC', option_type: 'CALL', strike_price: 105, strike_time: today }] }
      : { snapshot_list: [{ code: 'US.TESTC', option_open_interest: 100 }] };
    return Response.json({ ret_code: 0, data });
  });
  vi.stubGlobal('fetch', fetcher);
  const result = await loadMoomooReadings('TEST', 100, 'test-only-token');
  expect(fetcher).toHaveBeenCalledTimes(4);
  expect(result.capital[0]?.net).toBe(70);
  expect(result.capital[1]?.net).toBeNull();
  expect(result.callWall?.strike).toBe(105);
  expect(result.putFloor).toBeNull();
  expect(JSON.stringify(result)).not.toContain('test-only-token');
});
it('marks rejected credentials disconnected without fabricating readings', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })));
  const result = await loadMoomooReadings('TEST', 100, 'test-only-token');
  expect(result.connected).toBe(false);
  expect(result.callWall).toBeNull();
  expect(result.calls).toBeNull();
});