import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchMarketData, fetchMTF, generateDemoBars, MTF_CACHE_MS } from './marketData';
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('Market data rules', () => {
  it('creates 400 valid ascending candles without an API key', async () => {
    const network = vi.fn(); vi.stubGlobal('fetch', network);
    const result = await fetchMarketData('AXTI', '1D', '');
    expect(result.source).toBe('demo'); expect(result.bars).toHaveLength(400); expect(network).not.toHaveBeenCalled();
    result.bars.forEach((b, i) => { expect(b.high).toBeGreaterThanOrEqual(Math.max(b.open, b.close)); expect(b.low).toBeLessThanOrEqual(Math.min(b.open, b.close)); if (i) expect(b.time).toBeGreaterThan(result.bars[i - 1]?.time ?? Infinity); });
  });
  it('routes USDT symbols to Binance with 400 bars and daily interval', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => [[1700000000000, '100', '110', '90', '105', '500']] }); vi.stubGlobal('fetch', fetcher);
    const result = await fetchMarketData('BTCUSDT', '1D', '');
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=400'); expect(result.source).toBe('binance'); expect(result.bars[0]?.time).toBe(1700000000);
  });
  it('maps stock 15m to 15min and reverses newest-first results', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ values: [{ datetime: '2026-11-20 15:30:00', open: '10', high: '12', low: '9', close: '11', volume: '10' }, { datetime: '2026-11-20 15:15:00', open: '9', high: '11', low: '8', close: '10', volume: '20' }] }) }); vi.stubGlobal('fetch', fetcher);
    const result = await fetchMarketData('NVDA', '15m', 'test-key'); expect(fetcher.mock.calls[0]?.[0]).toContain('interval=15min&outputsize=400'); expect(result.bars[0]?.close).toBe(10); expect(result.bars[1]?.close).toBe(11);
  });
  it('caches all four MTF rows for exactly two minutes', async () => {
    expect(MTF_CACHE_MS).toBe(120000);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000000);
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => [[1700000000000, '100', '110', '90', '105', '500']] }); vi.stubGlobal('fetch', fetcher);
    await fetchMTF('TESTUSDT', ''); expect(fetcher).toHaveBeenCalledTimes(4);
    clock.mockReturnValue(1119999); await fetchMTF('TESTUSDT', ''); expect(fetcher).toHaveBeenCalledTimes(4);
    clock.mockReturnValue(1120000); await fetchMTF('TESTUSDT', ''); expect(fetcher).toHaveBeenCalledTimes(8);
  });
  it('uses requested interval spacing for demo candles', () => { const bars = generateDemoBars('AXTI', '4h'); expect((bars[1]?.time ?? 0) - (bars[0]?.time ?? 0)).toBe(14400); });
});
