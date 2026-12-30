import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchMarketData, fetchMTF, generateDemoBars, MTF_CACHE_MS, fetchAlpaca, liveAllowed, ETF_PAIRS, fetchHybridMTF, clearHybridCache, fetchHybrid, isLeveragedETF, aggregateBars, HISTORY_BARS, TIMEFRAMES } from './marketData';
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); clearHybridCache(); });
describe('Market data rules', () => {
  it('includes 1H, 2H, 3H, 4H and daily MTF with deeper intraday targets', () => {
    expect(TIMEFRAMES).toEqual(['15m', '1h', '2h', '3h', '4h', '1D']);
    expect(HISTORY_BARS).toEqual({ '15m': 2500, '1h': 2000, '2h': 2000, '3h': 1500, '4h': 1500, '1D': 800 });
  });
  it('aggregates real hourly OHLCV into UTC-aligned 3H candles without filling gaps', () => {
    const rows = [0, 3600, 7200, 21600].map((time, i) => ({ time, open: 10 + i, high: 20 + i, low: 5 - i, close: 11 + i, volume: 100 }));
    expect(aggregateBars(rows, 10800)).toEqual([
      { time: 0, open: 10, high: 22, low: 3, close: 13, volume: 300 },
      { time: 21600, open: 13, high: 23, low: 2, close: 14, volume: 100 },
    ]);
  });
  it('uses hourly Twelve Data candles for unsupported 3H requests', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ values: [{ datetime: '2026-11-20 15:00:00', open: '10', high: '12', low: '9', close: '11', volume: '10' }] }) });
    vi.stubGlobal('fetch', fetcher);
    await fetchMarketData('AMA', '3h', 'test');
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('interval=1h&outputsize=4500&timezone=UTC');
  });
  it('live loads never fall back to Twelve Data when Alpaca is unavailable', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('down')); vi.stubGlobal('fetch', fetcher);
    await expect(fetchHybrid('AMAT', '1h', { alpacaId: 'a', alpacaSecret: 'b', twelve: 't' }, { force: true, allowTwelve: false })).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('/api/yahoo');
    expect(String(fetcher.mock.calls[1]?.[0])).toContain('alpaca');
  });
  it('follows Alpaca pagination to retrieve older real candles', async () => {
    const row = (t: string) => ({ t, o: 10, h: 12, l: 9, c: 11, v: 20 });
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ bars: [row('2026-11-20T15:00:00Z')], next_page_token: 'older-page' }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ bars: [row('2025-11-20T15:00:00Z')], next_page_token: null }) });
    vi.stubGlobal('fetch', fetcher);
    const bars = await fetchAlpaca('AMAT', '1h', { alpacaId: 'a', alpacaSecret: 'b', twelve: '' });
    expect(bars).toHaveLength(2);
    expect(bars[0]?.time).toBe(Date.parse('2025-11-20T15:00:00Z') / 1000);
    expect(String(fetcher.mock.calls[1]?.[0])).toContain('page_token=older-page');
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('limit=2000');
  });
  it('tries Yahoo first, then Twelve Data for paired ETFs and Alpaca for regular stocks', async () => {
    expect(isLeveragedETF('AMA')).toBe(true); expect(isLeveragedETF('AMAT')).toBe(false);
    const fetcher = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }); vi.stubGlobal('fetch', fetcher);
    const keys = { alpacaId: 'a', alpacaSecret: 'b', twelve: 't' };
    await fetchHybrid('AMA', '1D', keys).catch(() => {});
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('/api/yahoo');
    expect(String(fetcher.mock.calls[1]?.[0])).toContain('twelvedata');
    fetcher.mockClear(); await fetchHybrid('NVDA', '1D', keys).catch(() => {});
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('/api/yahoo');
    expect(String(fetcher.mock.calls[1]?.[0])).toContain('alpaca');
  });
  it('never loads Binance crypto for a US stock ticker, even when the market is closed', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('down')); vi.stubGlobal('fetch', fetcher);
    await expect(fetchHybrid('AXTI', '1D', { alpacaId: 'a', alpacaSecret: 'b', twelve: 't' }, { force: true, now: new Date('2026-11-28T12:00:00Z') })).rejects.toBeTruthy();
    expect(fetcher.mock.calls.some(c => String(c[0]).includes('binance'))).toBe(false);
  });
  it('detects 401 from the ETF backup and swaps to Alpaca after Yahoo fails', async () => {
    const fetcher = vi.fn()
      .mockRejectedValueOnce(new Error('Yahoo unavailable'))
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ code: 401, message: 'Invalid API key' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ bars: [{ t: '2026-11-23T14:30:00Z', o: 10, h: 12, l: 9, c: 11, v: 20 }] }) });
    vi.stubGlobal('fetch', fetcher);
    const res = await fetchHybrid('AMA', '1D', { alpacaId: 'a', alpacaSecret: 'b', twelve: 'bad' }, { force: true });
    expect(res.source).toBe('alpaca');
    expect(res.notice).toContain('Twelve Data returned 401');
    expect(res.notice).toContain('Alpaca');
  });
  it('uses Yahoo successfully without calling saved-key providers for stocks or ETFs', async () => {
    const yahooPayload = { chart: { result: [{ timestamp: [1700000000], indicators: { quote: [{ open: [10], high: [12], low: [9], close: [11], volume: [100] }] } }] } };
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => yahooPayload });
    vi.stubGlobal('fetch', fetcher);
    for (const symbol of ['NVDA', 'AMA']) {
      const res = await fetchHybrid(symbol, '1D', { alpacaId: 'bad', alpacaSecret: 'bad', twelve: 'bad' }, { force: true });
      expect(res.source).toBe('yahoo');
      expect(res.feed).toBe('Yahoo (free)');
      expect(res.notice).toBeUndefined();
    }
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.every(c => String(c[0]).startsWith('/api/yahoo'))).toBe(true);
  });
  it('falls back from Yahoo to Alpaca during live refresh without calling Twelve Data', async () => {
    const fetcher = vi.fn()
      .mockRejectedValueOnce(new Error('Yahoo unavailable'))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ bars: [{ t: '2026-11-23T14:30:00Z', o: 10, h: 12, l: 9, c: 11, v: 20 }] }) });
    vi.stubGlobal('fetch', fetcher);
    const res = await fetchHybrid('AMAT', '1h', { alpacaId: 'a', alpacaSecret: 'b', twelve: 't' }, { force: true, allowTwelve: false });
    expect(res.source).toBe('alpaca');
    expect(fetcher.mock.calls.some(c => String(c[0]).includes('twelvedata'))).toBe(false);
  });
  it('uses Twelve Data only after Yahoo and Alpaca fail, preserving the 401 notice', async () => {
    const fetcher = vi.fn()
      .mockRejectedValueOnce(new Error('Yahoo unavailable'))
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ values: [{ datetime: '2026-11-20', open: '10', high: '12', low: '9', close: '11', volume: '10' }] }) });
    vi.stubGlobal('fetch', fetcher);
    const res = await fetchHybrid('BACKUPTEST', '1D', { alpacaId: 'a', alpacaSecret: 'b', twelve: 't' }, { force: true });
    expect(res.source).toBe('twelve');
    expect(res.notice).toContain('Alpaca returned 401');
    expect(fetcher.mock.calls.map(c => String(c[0]).split('?')[0])).toEqual(['/api/yahoo', 'https://data.alpaca.markets/v2/stocks/BACKUPTEST/bars', 'https://api.twelvedata.com/time_series']);
    fetcher.mockClear().mockRejectedValue(new Error('down'));
    await expect(fetchHybrid('BACKUPTEST', '1D', { alpacaId: 'a', alpacaSecret: 'b', twelve: 't' }, { allowTwelve: false })).rejects.toThrow();
    expect(fetcher.mock.calls.some(c => String(c[0]).includes('twelvedata'))).toBe(false);
  });
  it('routes non-USDT tickers to Binance when explicit crypto mode is selected, keeping stocks mode isolated', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => [[1700000000000, '30', '35', '28', '34', '500']] });
    vi.stubGlobal('fetch', fetcher);
    const res = await fetchHybrid('AXTI', '1D', { alpacaId: 'a', alpacaSecret: 'b', twelve: 't' }, { force: true, mode: 'crypto' });
    expect(res.source).toBe('binance');
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('symbol=AXTIUSDT');
  });
  it('labels short-Alpaca history fallback with the actual Twelve Data provider', async () => {
    const thin = generateDemoBars('AXTI', '1D').slice(0, 119).map(b => ({ t: new Date(b.time * 1000).toISOString(), o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume }));
    const full = generateDemoBars('AXTI', '1D').map(b => ({ datetime: new Date(b.time * 1000).toISOString(), open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }));
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('Yahoo unavailable')).mockResolvedValueOnce({ ok: true, json: async () => ({ bars: thin }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ values: full }) });
    vi.stubGlobal('fetch', fetcher);
    const result = await fetchHybrid('AXTI', '1D', { alpacaId: 'test', alpacaSecret: 'test', twelve: 'test' }, { force: true });
    expect(result.bars).toHaveLength(400);
    expect(result.source).toBe('twelve');
    expect(result.feed).toBe('Twelve Data Backup');
    expect(fetcher.mock.calls[2]?.[0]).toContain('outputsize=800');
  });
  it('keeps thin Alpaca candles when Twelve Data fails', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('Yahoo unavailable')).mockResolvedValueOnce({ ok: true, json: async () => ({ bars: [{ t: '2026-11-23T14:30:00Z', o: 10, h: 12, l: 9, c: 11, v: 20 }] }) }).mockRejectedValueOnce(new Error('Unavailable'));
    vi.stubGlobal('fetch', fetcher);
    const { bars, source } = await fetchHybrid('THINTEST', '1D', { alpacaId: 'test', alpacaSecret: 'test', twelve: 'test' }, { force: true });
    expect(source).toBe('alpaca');
    expect(bars).toHaveLength(1); expect(bars[0]?.close).toBe(11);
  });
  it('does not fall back at 120 Alpaca bars', async () => {
    const rows = generateDemoBars('AXTI', '1D').slice(0, 120).map(b => ({ t: new Date(b.time * 1000).toISOString(), o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume }));
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ bars: rows }) }); vi.stubGlobal('fetch', fetcher);
    expect(await fetchAlpaca('AXTI', '1D', { alpacaId: 'test', alpacaSecret: 'test', twelve: 'test' })).toHaveLength(120);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('rejects missing Alpaca bars', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
    await expect(fetchAlpaca('AXTI', '1D', { alpacaId: 'test', alpacaSecret: 'test', twelve: '' })).rejects.toThrow('No Alpaca data');
  });
  it('staggers hybrid MTF requests by 250ms and uses cached rows', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => [[1700000000000, '100', '110', '90', '105', '500']] }); vi.stubGlobal('fetch', fetcher);
    const keys = { alpacaId: '', alpacaSecret: '', twelve: '' };
    const pending = fetchHybridMTF('MTFTESTUSDT', keys);
    await vi.advanceTimersByTimeAsync(0); expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(249); expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1); expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000); await pending; expect(fetcher).toHaveBeenCalledTimes(6);
    const cached = fetchHybridMTF('MTFTESTUSDT', keys);
    await vi.advanceTimersByTimeAsync(1250); await cached; expect(fetcher).toHaveBeenCalledTimes(6);
  });
  it('does not impose Twelve Data delays on Yahoo MTF loads just because a key is saved', async () => {
    vi.useFakeTimers();
    const payload = { chart: { result: [{ timestamp: [1700000000], indicators: { quote: [{ open: [10], high: [12], low: [9], close: [11], volume: [100] }] } }] } };
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => payload });
    vi.stubGlobal('fetch', fetcher);
    const pending = fetchHybridMTF('YAHOOMTF', { alpacaId: 'a', alpacaSecret: 'b', twelve: 't' }, 'stocks');
    await vi.advanceTimersByTimeAsync(1250);
    const result = await pending;
    expect(TIMEFRAMES.every(tf => result[tf].source === 'yahoo')).toBe(true);
    expect(fetcher.mock.calls.every(c => String(c[0]).startsWith('/api/yahoo'))).toBe(true);
  });
  it('allows crypto all day and US stocks only in open sessions', () => {
    expect(liveAllowed('BTCUSDT', 'Binance 24/7', new Date('2026-11-22T15:00:00Z'))).toBe(true);
    expect(liveAllowed('AXTI', 'Alpaca RTH', new Date('2026-11-22T15:00:00Z'))).toBe(false);
    expect(liveAllowed('AXTI', 'Alpaca Extended', new Date('2026-11-23T09:00:00Z'))).toBe(true);
    expect(liveAllowed('AXTI', 'Alpaca Extended', new Date('2026-11-24T01:00:00Z'))).toBe(false);
  });
  it('preserves all specified stock and ETF pairings', () => {
    expect(ETF_PAIRS).toEqual({ AMAT: ['AMA'], AXTI: ['AXTL', 'AXTU'], NVDA: ['NVDX', 'NVDL'], INTC: ['INTW'], APP: ['APPX'], WDC: ['WDCX'], SPCX: ['SPCH'], SPOT: ['SPOG'], TSLA: ['TSLL'], QQQ: ['TQQQ'] });
  });
  it('creates 400 valid ascending candles without an API key', async () => {
    const network = vi.fn(); vi.stubGlobal('fetch', network);
    const result = await fetchMarketData('AXTI', '1D', '');
    expect(result.source).toBe('demo'); expect(result.bars).toHaveLength(400); expect(network).not.toHaveBeenCalled();
    result.bars.forEach((b, i) => { expect(b.high).toBeGreaterThanOrEqual(Math.max(b.open, b.close)); expect(b.low).toBeLessThanOrEqual(Math.min(b.open, b.close)); if (i) expect(b.time).toBeGreaterThan(result.bars[i - 1]?.time ?? Infinity); });
  });
  it('routes USDT symbols to Binance with 800 daily bars and daily interval', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => [[1700000000000, '100', '110', '90', '105', '500']] }); vi.stubGlobal('fetch', fetcher);
    const result = await fetchMarketData('BTCUSDT', '1D', '');
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=800'); expect(result.source).toBe('binance'); expect(result.bars[0]?.time).toBe(1700000000);
  });
  it('maps stock 15m to 15min and reverses newest-first results', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ values: [{ datetime: '2026-11-20 15:30:00', open: '10', high: '12', low: '9', close: '11', volume: '10' }, { datetime: '2026-11-20 15:15:00', open: '9', high: '11', low: '8', close: '10', volume: '20' }] }) }); vi.stubGlobal('fetch', fetcher);
    const result = await fetchMarketData('NVDA', '15m', 'test-key'); expect(fetcher.mock.calls[0]?.[0]).toContain('interval=15min&outputsize=2500'); expect(result.bars[0]?.close).toBe(10); expect(result.bars[1]?.close).toBe(11);
  });
  it('caches all six MTF rows for exactly two minutes', async () => {
    expect(MTF_CACHE_MS).toBe(120000);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000000);
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => [[1700000000000, '100', '110', '90', '105', '500']] }); vi.stubGlobal('fetch', fetcher);
    await fetchMTF('TESTUSDT', ''); expect(fetcher).toHaveBeenCalledTimes(6);
    clock.mockReturnValue(1119999); await fetchMTF('TESTUSDT', ''); expect(fetcher).toHaveBeenCalledTimes(6);
    clock.mockReturnValue(1120000); await fetchMTF('TESTUSDT', ''); expect(fetcher).toHaveBeenCalledTimes(12);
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

import { adjustSplits } from './marketData';
describe('split adjustment', () => {
  const day = (d: number, h = 14) => Date.UTC(2026, 11, d, h, 30) / 1000;
  const bar = (time: number, o: number, c: number) => ({ time, open: o, high: Math.max(o, c) * 1.01, low: Math.min(o, c) * 0.99, close: c, volume: 1000 });
  it('rescales pre-split bars after a 1-for-4 reverse split so the % change is real', () => {
    const bars = [bar(day(10), 6.3, 6.1), bar(day(11), 5.9, 6.17), bar(day(14), 6.12, 6.64), bar(day(15), 26.95, 27.9)];
    const adj = adjustSplits(bars);
    expect(adj[2]!.close).toBeCloseTo(26.56, 2);
    const change = (adj[3]!.close - adj[2]!.close) / adj[2]!.close * 100;
    expect(change).toBeGreaterThan(4);
    expect(change).toBeLessThan(7);
    expect(adj[0]!.close).toBeCloseTo(24.4, 2);
    expect(adj[2]!.volume).toBeCloseTo(250, 5);
    expect(adj[3]!.close).toBe(27.9);
  });
  it('adjusts intraday bars only across a session boundary', () => {
    const bars = [bar(day(14, 15), 6.6, 6.64), bar(day(14, 18), 6.64, 6.7), bar(day(15, 14), 26.9, 27.5)];
    const adj = adjustSplits(bars);
    expect(adj[1]!.close).toBeCloseTo(26.8, 2);
  });
  it('leaves ordinary overnight gaps and already adjusted series alone', () => {
    const bars = [bar(day(10), 10, 10), bar(day(11), 11.5, 11.6), bar(day(14), 26.5, 26.56), bar(day(15), 26.95, 27.9)];
    expect(adjustSplits(bars).map(b => b.close)).toEqual(bars.map(b => b.close));
  });
  it('handles a forward 2-for-1 split', () => {
    const bars = [bar(day(10), 100, 101), bar(day(11), 50.5, 51)];
    expect(adjustSplits(bars)[0]!.close).toBeCloseTo(50.5, 2);
  });
  it('uses split events when provided, even if the gap is partly masked', () => {
    const bars = [bar(day(14), 6.5, 6.64), bar(day(15), 25.2, 26)];
    const adj = adjustSplits(bars, [{ time: day(15, 9), factor: 0.25 }]);
    expect(adj[0]!.close).toBeCloseTo(26.56, 2);
  });
});
