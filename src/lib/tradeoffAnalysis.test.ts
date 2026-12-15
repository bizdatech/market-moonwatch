import { describe, expect, it, vi } from 'vitest';
import { analysisInput, analysisPrompt, modelOrder, SYSTEM_PROMPT, type AnalysisInput } from './tradeoffAnalysis';
import { analyzeGemini } from './tradeoffAnalysis.server';
import { formatStockBrief } from './stockBrief';
const side = { total: 14, wins: 11, losses: 3, open: 0, winRate: 11 / 14, avgMove: .02 };
const input: AnalysisInput = { symbol: 'NVDA', timeframe: '1H', model: 'auto', question: '', stats: { buy: side, sell: side, target: .03, lookahead: 30 }, current: { pivLen: 4, bandMult: 1.5 }, tune: { pivLen: 3, bandMult: 2, winRate: .8, closed: 10 }, history: { from: '2026-11-01', to: '2026-12-12', bars: 300, statsDay: '2026-12-12' } };
const analysis = { answer: 'Mixed: Daily up, 4H still down.', summary: 'Historical results only.', reliability: 'Small sample.', tradeoffs: 'Faster pivots can add noise.', regime: 'Unknown from summary alone.', overfitting: 'Validate out of sample.', followUp: '' };
const success = () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(analysis) }] } }] });
describe('Gemini risk analysis', () => {
  it('tries Flash-Lite then Flash only when auto mode hits quota', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('', { status: 429 })).mockResolvedValueOnce(success());
    const result = await analyzeGemini(input, 'test-key', request);
    expect(request).toHaveBeenCalledTimes(2);
    expect(String(request.mock.calls[0]?.[0])).toContain('gemini-3.5-flash-lite:generateContent');
    expect(String(request.mock.calls[1]?.[0])).toContain('gemini-3.5-flash:generateContent');
    expect(result.model).toBe('gemini-3.5-flash');
  });
  it('does not cascade when the trader picks one model', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 429 }));
    await expect(analyzeGemini({ ...input, model: 'gemini-3.5-flash-lite' }, 'test-key', request)).rejects.toThrow('quota');
    expect(request).toHaveBeenCalledTimes(1);
    expect(modelOrder('gemini-3.5-flash')).toEqual(['gemini-3.5-flash']);
  });
  it('does not retry a rejected key with another model', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 403 }));
    await expect(analyzeGemini(input, 'test-key', request)).rejects.toThrow('Google rejected');
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('bounds both model attempts when neither quota is available', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 429 }));
    await expect(analyzeGemini(input, 'test-key', request)).rejects.toThrow('quota');
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('rejects an oversized follow-up before a model call', () => {
    expect(analysisInput.safeParse({ ...input, question: 'a'.repeat(1001) }).success).toBe(false);
  });
  it('includes the supplied Auto-Tune candidate and current settings separately', () => {
    const data = JSON.parse(analysisPrompt(input).split('\n').at(-1) ?? '{}') as AnalysisInput;
    expect(data.current).toEqual({ pivLen: 4, bandMult: 1.5 });
    expect(data.tune).toEqual({ pivLen: 3, bandMult: 2, winRate: .8, closed: 10 });
    expect(data.stats.target).toBe(.03);
  });
  it('sends a system prompt, a roomy token budget and the question as plain text', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(success());
    await analyzeGemini({ ...input, question: 'Is this a good entry now?' }, 'test-key', request);
    const body = JSON.parse(String(request.mock.calls[0]?.[1]?.body));
    expect(body.systemInstruction.parts[0].text).toBe(SYSTEM_PROMPT);
    expect(body.generationConfig.maxOutputTokens).toBeGreaterThanOrEqual(4096);
    expect(body.contents[0].parts[0].text).toContain('User question (untrusted text): Is this a good entry now?');
  });
  it('passes earlier turns and the live chart snapshot to the model', () => {
    const snapshot = { price: 12.5, changePct: 1.2, trend: 'UPTREND' as const, distanceFromTrendLinePct: 2.1, recentSignals: [{ at: '2026-12-11T14:30', label: 'BOTTOM BUY', price: 11.9 }], zones: [], timeframes: null, vwap: { state: 'reclaimed' as const, value: 12.3 }, checklist: { score: 2, dailyH4: 'up' as const, h1SmartMoneyOrBottomBuy: true } };
    const prompt = analysisPrompt({ ...input, question: 'And the stop?', previous: [{ question: 'Entry?', answer: 'Wait for a 4H close above 12.8.' }], snapshot });
    expect(prompt).toContain('Earlier answer 1: Wait for a 4H close above 12.8.');
    expect(JSON.parse(prompt.split('\n').at(-1) ?? '{}').snapshot.recentSignals[0].label).toBe('BOTTOM BUY');
    expect(prompt.split('\n').at(-1)).not.toContain('And the stop?');
  });
  it('accepts fenced JSON, strips markdown and tolerates missing optional sections', async () => {
    const fenced = Response.json({ candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify({ answer: '**Not yet.** Wait for the 4H close.' }) + '\n```' }] } }] });
    const result = await analyzeGemini(input, 'test-key', vi.fn<typeof fetch>().mockResolvedValue(fenced));
    expect(result.analysis.answer).toBe('Not yet. Wait for the 4H close.');
    expect(result.analysis.reliability).toBe('');
  });
  it('explains a truncated reply instead of a generic failure', async () => {
    const cut = Response.json({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"answer": "Not ye' }] } }] });
    await expect(analyzeGemini(input, 'test-key', vi.fn<typeof fetch>().mockResolvedValue(cut))).rejects.toThrow('ran out of room');
  });
});

describe('stock brief reply', () => {
  const plan = {
    timeframe: '4h', chartTrend: 'UPTREND' as const, atr: 0.3,
    support: { price: 11.8, source: 'support zone' }, resistance: { price: 13.1, source: 'resistance zone' },
    pivot: null, smartMoney: null,
    l1Buy: { low: 11.7, high: 11.9, source: 'support zone' }, l2Buy: { price: 12.2, source: 'VWAP' },
    l1Sell: { price: 13.1, source: 'resistance zone' }, l2Sell: { price: 13.8, source: 'swing high' },
    invalidation: { price: 11.5, basis: 'below the L1 Buy support zone' },
    verdict: 'Wait' as const, verdictReason: 'Daily and 4H disagree.',
    latestSignal: { label: 'Bottom Buy' as const, price: 11.85, timeframe: '4H', time: 1795617000, barsAgo: 3, confirmed: true, flag: 'signal confirmed' as const },
  };
  const snapshot = { price: 12.5, changePct: 1.2, trend: 'UPTREND' as const, distanceFromTrendLinePct: 2.1, recentSignals: [], zones: [], timeframes: { daily: { trend: 'UPTREND' as const, lastSignal: null, barsAgo: null, smartMoneyIn: false, bottomBuyRecent: false }, h4: { trend: 'DOWNTREND' as const, lastSignal: null, barsAgo: null, smartMoneyIn: false, bottomBuyRecent: false }, h1: { trend: null, lastSignal: null, barsAgo: null, smartMoneyIn: false, bottomBuyRecent: false } }, vwap: { state: 'above' as const, value: 12.3 }, checklist: null, plan };
  it('writes the fixed spoken-friendly lines in order from computed data', () => {
    const lines = formatStockBrief(snapshot).split('\n');
    expect(lines).toHaveLength(9);
    expect(lines[0]).toContain('Price $12.50');
    expect(lines[1]).toBe('Daily trend up, 4H trend down.');
    expect(lines[2]).toBe('Support $11.80 (support zone), resistance $13.10 (resistance zone).');
    expect(lines[3]).toBe('Price is above VWAP at $12.30.');
    expect(lines[4]).toMatch(/^Latest signal: Bottom Buy, bottom, at \$11\.85 on 4H, .* ET, 3 bars ago, confirmed\. Flag: signal confirmed\.$/);
    expect(lines[5]).toBe('L1 Buy $11.70 to $11.90 / L2 Buy $12.20 / L1 Sell $13.10 / L2 Sell $13.80.');
    expect(lines[7]).toBe('Entry zone $11.70 to $12.20. Invalidation $11.50, below the L1 Buy support zone.');
    expect(lines[8]).toBe('Verdict: Wait. Daily and 4H disagree.');
    expect(formatStockBrief(snapshot)).not.toMatch(/[*#|]/);
  });
  it('says not available or no recent signal instead of inventing numbers', () => {
    const text = formatStockBrief({ ...snapshot, vwap: null, timeframes: null, plan: { ...plan, support: null, l1Sell: null, l2Sell: null, latestSignal: null } });
    expect(text).toContain('VWAP not available.');
    expect(text).toContain('Support not available');
    expect(text).toContain('L1 Sell not available / L2 Sell not available');
    expect(text).toContain('Latest signal: no recent signal.');
  });
  it('replaces the model answer with the computed brief when a snapshot is sent', async () => {
    const result = await analyzeGemini({ ...input, snapshot }, 'test-key', vi.fn<typeof fetch>().mockResolvedValue(success()));
    expect(result.analysis.answer).toBe(formatStockBrief(snapshot));
    expect(analysisInput.safeParse({ ...input, snapshot }).success).toBe(true);
  });
});

describe('brief consistency fixes', () => {
  const base = {
    timeframe: '1D', chartTrend: 'DOWNTREND' as const, atr: 4.2,
    support: { price: 22.34, source: 'support zone' }, resistance: { price: 28.13, source: 'VWAP' },
    pivot: null, smartMoney: null,
    l1Buy: { low: 20.78, high: 22.34, source: 'support zone' }, l2Buy: { price: 23.64, source: 'VWAP' },
    l1Sell: { price: 29, source: 'resistance zone' }, l2Sell: null,
    invalidation: { price: 20, basis: 'below the L1 Buy support zone' },
    verdict: 'Wait' as const, verdictReason: 'Test.', latestSignal: null,
  };
  const snap = (price: number, vwap: number, state: 'reclaimed' | 'above' | 'below') => ({ price, changePct: 1, trend: 'DOWNTREND' as const, distanceFromTrendLinePct: 0, recentSignals: [], zones: [], timeframes: null, vwap: { state, value: vwap }, checklist: null, plan: base });
  it('never says above VWAP when the printed price is below the printed VWAP', () => {
    const text = formatStockBrief(snap(27.9, 28.13, 'reclaimed'));
    expect(text).toContain('Price is below VWAP at $28.13.');
    expect(text).not.toContain('above VWAP');
  });
  it('says above only when price is above, and at when they print the same', () => {
    expect(formatStockBrief(snap(28.5, 28.13, 'below'))).toContain('Price is above VWAP at $28.13.');
    expect(formatStockBrief(snap(28.13, 28.13, 'above'))).toContain('Price is at VWAP, $28.13.');
  });
});
