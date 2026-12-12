import { describe, expect, it, vi } from 'vitest';
import { analysisInput, analysisPrompt, modelOrder, type AnalysisInput } from './tradeoffAnalysis';
import { analyzeGemini } from './tradeoffAnalysis.server';
const side = { total: 14, wins: 11, losses: 3, open: 0, winRate: 11 / 14, avgMove: .02 };
const input: AnalysisInput = { symbol: 'NVDA', timeframe: '1H', model: 'auto', question: '', stats: { buy: side, sell: side, target: .03, lookahead: 30 }, current: { pivLen: 4, bandMult: 1.5 }, tune: { pivLen: 3, bandMult: 2, winRate: .8, closed: 10 }, history: { from: '2026-11-01', to: '2026-12-12', bars: 300, statsDay: '2026-12-12' } };
const analysis = { summary: 'Historical results only.', reliability: 'Small sample.', tradeoffs: 'Faster pivots can add noise.', regime: 'Unknown from summary alone.', overfitting: 'Validate out of sample.', followUp: '' };
const success = () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(analysis) }] } }] });
describe('Gemini risk analysis', () => {
  it('tries Flash-Lite then Flash only when auto mode hits quota', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('', { status: 429 })).mockResolvedValueOnce(success());
    const result = await analyzeGemini(input, 'test-key', request);
    expect(request).toHaveBeenCalledTimes(2);
    expect(String(request.mock.calls[0]?.[0])).toContain('gemini-2.5-flash-lite:generateContent');
    expect(String(request.mock.calls[1]?.[0])).toContain('gemini-2.5-flash:generateContent');
    expect(result.model).toBe('gemini-2.5-flash');
  });
  it('does not cascade when the trader picks one model', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 429 }));
    await expect(analyzeGemini({ ...input, model: 'gemini-2.5-flash-lite' }, 'test-key', request)).rejects.toThrow('quota');
    expect(request).toHaveBeenCalledTimes(1);
    expect(modelOrder('gemini-2.5-flash')).toEqual(['gemini-2.5-flash']);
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
});