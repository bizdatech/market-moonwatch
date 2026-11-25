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
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=400'); expect(result.source).toBe('binance'); expect(result.bars[0]?.time).toBe(1700000000);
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
import { isUSMarketOpen, searchSymbols, rankMatches } from './marketData';
describe('Search and session rules', () => {
  it('fetches any non-USDT ticker from Twelve Data (no whitelist)', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ values: [{ datetime: '2026-11-20', open: '1', high: '2', low: '0.5', close: '1.5', volume: '1' }] }) }); vi.stubGlobal('fetch', fetcher);
    const r = await fetchMarketData('COHR', '1D', 'k'); expect(fetcher.mock.calls[0]?.[0]).toContain('symbol=COHR'); expect(r.source).toBe('twelve');
  });
  it('calls symbol_search with outputsize 12', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ symbol: 'TSLA', instrument_name: 'Tesla', exchange: 'NASDAQ', instrument_type: 'Common Stock', country: 'United States' }] }) }); vi.stubGlobal('fetch', fetcher);
    const r = await searchSymbols('TSL', 'k'); expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.twelvedata.com/symbol_search?symbol=TSL&outputsize=12&apikey=k'); expect(r[0]?.symbol).toBe('TSLA');
  });
  it('ranks US exchanges ahead of foreign listings', () => {
    const r = rankMatches([{ symbol: 'X', name: '', exchange: 'LSE', type: 'Common Stock', country: 'UK' }, { symbol: 'Y', name: '', exchange: 'NYSE Arca', type: 'ETF', country: 'United States' }]); expect(r[0]?.symbol).toBe('Y');
  });
  it('US market open 9:30–16:00 ET weekdays only', () => {
    expect(isUSMarketOpen(new Date('2026-11-23T14:29:00Z'))).toBe(false); // Mon 9:29 ET
    expect(isUSMarketOpen(new Date('2026-11-23T14:30:00Z'))).toBe(true);
    expect(isUSMarketOpen(new Date('2026-11-23T20:59:00Z'))).toBe(true);
    expect(isUSMarketOpen(new Date('2026-11-23T21:00:00Z'))).toBe(false);
    expect(isUSMarketOpen(new Date('2026-11-22T15:00:00Z'))).toBe(false); // Sunday
  });
});
