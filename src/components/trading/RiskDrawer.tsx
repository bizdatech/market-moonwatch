import { useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Loader2, Send, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { analyzeTradeoffs } from '@/lib/tradeoffAnalysis.functions';
import { GEMINI_MODELS, type AnalysisInput, type RiskAnalysis } from '@/lib/tradeoffAnalysis';

type Turn = { question: string; model: string; analysis: RiskAnalysis; generatedAt: string };
const DETAIL_SECTIONS = [['summary', 'Current read'], ['reliability', 'Sample reliability'], ['tradeoffs', 'Speed vs. false alarms'], ['regime', 'Market regime'], ['overfitting', 'Overfitting & validation']] as const;
const QUICK_QUESTIONS = ['Is this a good entry now?', 'What would invalidate this setup?', 'Daily vs 4H: do they agree?'];

export function RiskDrawer({ open, onOpenChange, context }: { open: boolean; onOpenChange: (open: boolean) => void; context: Omit<AnalysisInput, 'model' | 'question' | 'previous'> | null }) {
  const call = useServerFn(analyzeTradeoffs);
  const [model, setModel] = useState<AnalysisInput['model']>('auto');
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const run = async (asked = question) => {
    if (!context || pending.current) return;
    const text = asked.trim();
    pending.current = true; setBusy(true); setError('');
    try {
      // Send the last few turns so follow-ups ("and the stop?") keep their context.
      const previous = turns.slice(0, 3).reverse().map(t => ({ question: t.question, answer: t.analysis.answer.slice(0, 2500) }));
      const result = await call({ data: { ...context, model, question: text, previous } });
      setTurns(prev => [{ question: text, ...result }, ...prev]); setQuestion('');
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to analyze. Please retry.'); }
    finally { pending.current = false; setBusy(false); }
  };
  return <section hidden={!open} className="risk-drawer" aria-label="AI analysis panel">
    <header className="risk-panel-header"><h2 className="flex items-center gap-2"><ShieldCheck size={16} className="text-primary" />AI Risk & Tradeoffs</h2><Button variant="ghost" size="icon" aria-label="Back to watchlist" title="Back to watchlist" onClick={() => onOpenChange(false)}><X size={16} /></Button></header>
    <p className="risk-context">{context ? `${context.symbol} · ${context.timeframe} · Pivot ${context.current.pivLen} · Band ${context.current.bandMult}` : 'Real chart history required'}</p>
    <div className="risk-controls"><label className="text-muted-foreground text-xs" htmlFor="risk-model">Gemini model</label><Select value={model} onValueChange={v => { if (v === 'auto' || GEMINI_MODELS.some(m => m === v)) setModel(v as AnalysisInput['model']); }} disabled={busy}><SelectTrigger id="risk-model"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="auto">Auto · Flash-Lite → Flash</SelectItem>{GEMINI_MODELS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select>
    {context && <div className="risk-snapshot"><span>History: {context.history.from.slice(0,10)} – {context.history.to.slice(0,10)}</span><span>{context.history.bars} bars · Stats cached {context.history.statsDay} UTC</span><span>Bottom Buy: {context.stats.buy.wins}/{context.stats.buy.wins + context.stats.buy.losses} closed · Top Sell: {context.stats.sell.wins}/{context.stats.sell.wins + context.stats.sell.losses} closed</span><span>Target ±{(context.stats.target * 100).toFixed(0)}% · {context.stats.lookahead} bars</span><span>{context.tune ? `Auto-Tune candidate: pivot ${context.tune.pivLen} · band ${context.tune.bandMult} · ${(context.tune.winRate * 100).toFixed(1)}% (${context.tune.closed} closed)` : 'Auto-Tune: not run'}</span><span>{context.snapshot ? 'Live chart signals included' : 'Live chart signals unavailable'}</span></div>}
    <Button onClick={() => void run('')} disabled={busy || !context}>{busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}{busy ? 'Analyzing…' : turns.length ? 'Analyze again' : 'Analyze this setup'}</Button></div>
    {error && <p className="risk-error" role="alert">{error}</p>}
    <div className="risk-results" aria-live="polite">{turns.length ? turns.map((t, i) => <article className="risk-turn" key={t.generatedAt + i}>
      <p className="risk-source">{t.model} · {new Date(t.generatedAt).toLocaleTimeString()}</p>
      {t.question && <p className="risk-asked">You: {t.question}</p>}
      <section className="risk-section risk-answer"><h3>{t.question ? 'Answer' : 'Bottom line'}</h3><p>{t.analysis.answer}</p></section>
      {DETAIL_SECTIONS.some(([key]) => t.analysis[key]) && <details className="risk-more"><summary>More detail</summary>{DETAIL_SECTIONS.map(([key, title]) => t.analysis[key] ? <section className="risk-section" key={key}><h3>{title}</h3><p>{t.analysis[key]}</p></section> : null)}</details>}
    </article>) : <p className="text-muted-foreground text-sm">{context ? 'No analysis requested yet.' : 'Load real market data to analyze historical results.'}</p>}</div>
    <form className="risk-followup" onSubmit={e => { e.preventDefault(); if (question.trim()) void run(); }}><label htmlFor="risk-question">Ask about this setup</label>
      <div className="risk-chips">{QUICK_QUESTIONS.map(q => <button key={q} type="button" disabled={busy || !context} onClick={() => void run(q)}>{q}</button>)}</div>
      <Textarea id="risk-question" value={question} onChange={e => setQuestion(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (question.trim()) void run(); } }} maxLength={1000} rows={3} placeholder="Ask in English or 中文, e.g. Is the 4H bottom buy still valid?" disabled={busy} /><Button type="submit" variant="secondary" disabled={busy || !context || !question.trim()}><Send size={14} />Ask Gemini</Button><p>Historical analysis, not financial advice. No live news access. Google quotas and charges may apply; backup models can also be unavailable.</p></form>
  </section>;
}
