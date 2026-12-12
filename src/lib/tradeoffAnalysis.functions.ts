import { createServerFn } from '@tanstack/react-start';
import { analysisInput } from './tradeoffAnalysis';

export const analyzeTradeoffs = createServerFn({ method: 'POST' })
  .inputValidator((input: unknown) => analysisInput.parse(input))
  .handler(async ({ data }) => {
    const key = process.env['GOOGLE_API_KEY'];
    if (!key) throw new Error('Add your Google Gemini key in project secrets to enable analysis.');
    const { analyzeGemini, reserveAnalysis } = await import('./tradeoffAnalysis.server');
    reserveAnalysis();
    return analyzeGemini(data, key);
  });