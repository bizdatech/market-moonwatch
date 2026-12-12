import { analysisOutput, analysisPrompt, mayFallback, modelOrder, type AnalysisInput } from './tradeoffAnalysis';

// Best-effort shared instance guard; Google's project quotas remain the hard usage ceiling.
let windowStart = 0;
let requests = 0;
export function reserveAnalysis(now = Date.now()) {
  if (now - windowStart >= 3600000) { windowStart = now; requests = 0; }
  if (requests >= 20) throw new Error('Analysis limit reached. Please try again later.');
  requests++;
}
export async function analyzeGemini(data: AnalysisInput, key: string, request: typeof fetch = fetch) {
  for (const model of modelOrder(data.model)) {
    let response: Response;
    try {
      response = await request(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(25000),
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: analysisPrompt(data) }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 2000, responseMimeType: 'application/json' } }),
      });
    } catch { throw new Error('Gemini could not respond in time. Please try again.'); }
    if (!response.ok) {
      if (data.model === 'auto' && mayFallback(response.status) && model !== modelOrder(data.model).at(-1)) continue;
      if (response.status === 429) throw new Error('Google quota reached for the available models. Try later or check Google AI Studio.');
      if (response.status === 404) throw new Error('Google no longer accepts the selected Gemini 2.5 model for this key. A newer model needs to be selected before analysis can run.');
      if (response.status === 400 || response.status === 401 || response.status === 403) throw new Error('Google rejected this request. Check your Google key, model access and billing settings.');
      throw new Error('This Gemini model is unavailable. Try another model or retry later.');
    }
    const payload = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = payload.candidates?.[0]?.content?.parts?.map(p => p.text ?? '').join('') ?? '';
    try { return { model, analysis: analysisOutput.parse(JSON.parse(text)), generatedAt: new Date().toISOString() }; }
    catch { throw new Error('Gemini returned an incomplete analysis. Please retry.'); }
  }
  throw new Error('No Gemini model is available.');
}