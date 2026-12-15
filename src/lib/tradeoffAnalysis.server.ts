import { analysisOutput, analysisPrompt, mayFallback, modelOrder, SYSTEM_PROMPT, type AnalysisInput } from './tradeoffAnalysis';
import { formatStockBrief } from './stockBrief';

// Best-effort shared instance guard; Google's project quotas remain the hard usage ceiling.
let windowStart = 0;
let requests = 0;
export function reserveAnalysis(now = Date.now()) {
  if (now - windowStart >= 3600000) { windowStart = now; requests = 0; }
  if (requests >= 20) throw new Error('Analysis limit reached. Please try again later.');
  requests++;
}
type GeminiPayload = { candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[]; promptFeedback?: { blockReason?: string } };
const parseJson = (text: string) => JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
export async function analyzeGemini(data: AnalysisInput, key: string, request: typeof fetch = fetch) {
  for (const model of modelOrder(data.model)) {
    let response: Response;
    try {
      response = await request(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: analysisPrompt(data) }] }],
          // Gemini 3.x thinking tokens count against maxOutputTokens, so leave plenty of room or the JSON gets cut off.
          generationConfig: { temperature: 0.3, maxOutputTokens: 8192, responseMimeType: 'application/json' },
        }),
      });
    } catch { throw new Error('Gemini could not respond in time. Please try again.'); }
    if (!response.ok) {
      if (data.model === 'auto' && mayFallback(response.status) && model !== modelOrder(data.model).at(-1)) continue;
      if (response.status === 429) throw new Error('Google quota reached for the available models. Try later or check Google AI Studio.');
      if (response.status === 404) throw new Error('Google does not accept the selected Gemini 3.5 model for this key. Check model availability in Google AI Studio.');
      if (response.status === 400 || response.status === 401 || response.status === 403) throw new Error('Google rejected this request. Check your Google key, model access and billing settings.');
      throw new Error('This Gemini model is unavailable. Try another model or retry later.');
    }
    const payload = await response.json() as GeminiPayload;
    const candidate = payload.candidates?.[0];
    const text = candidate?.content?.parts?.map(p => p.text ?? '').join('') ?? '';
    if (!text && payload.promptFeedback?.blockReason) throw new Error('Gemini declined to answer this question. Try rephrasing it.');
    try { const analysis = analysisOutput.parse(parseJson(text)); if (data.snapshot) analysis.answer = formatStockBrief(data.snapshot); return { model, analysis, generatedAt: new Date().toISOString() }; }
    catch { throw new Error(candidate?.finishReason === 'MAX_TOKENS' ? 'Gemini ran out of room before finishing. Try a shorter question or retry.' : 'Gemini returned an incomplete analysis. Please retry.'); }
  }
  throw new Error('No Gemini model is available.');
}
