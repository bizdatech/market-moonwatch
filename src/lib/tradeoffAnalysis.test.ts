import { describe, expect, it, vi } from 'vitest';
import { analysisInput, analysisPrompt, modelOrder, SYSTEM_PROMPT, type AnalysisInput } from './tradeoffAnalysis';
import { analyzeGemini } from './tradeoffAnalysis.server';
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
