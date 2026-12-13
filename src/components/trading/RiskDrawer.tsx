import { useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Loader2, Send, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { analyzeTradeoffs } from '@/lib/tradeoffAnalysis.functions';
import { GEMINI_MODELS, type AnalysisInput, type RiskAnalysis } from '@/lib/tradeoffAnalysis';

export function RiskDrawer({ open, onOpenChange, context }: { open: boolean; onOpenChange: (open: boolean) => void; context: Omit<AnalysisInput, 'model' | 'question'> | null }) {
  const call = useServerFn(analyzeTradeoffs);
  const [model, setModel] = useState<AnalysisInput['model']>('auto');
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<{ model: string; analysis: RiskAnalysis; generatedAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const run = async () => {
    if (!context || pending.current) return;
    pending.current = true; setBusy(true); setError('');
    try { setResult(await call({ data: { ...context, model, question } })); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to analyze. Please retry.'); }
    finally { pending.current = false; setBusy(false); }
  };
  return <section hidden={!open} className="risk-drawer" aria-label="AI analysis panel">
    <header className="risk-panel-header"><h2 className="flex items-center gap-2"><ShieldCheck size={16} className="text-primary" />AI Risk & Tradeoffs</h2><Button variant="ghost" size="icon" aria-label="Back to watchlist" title="Back to watchlist" onClick={() => onOpenChange(false)}><X size={16} /></Button></header>
    <p className="risk-context">{context ? `${context.symbol} · ${context.timeframe} · Pivot ${context.current.pivLen} · Band ${context.current.bandMult}` : 'Real chart history required'}</p>
    <div className="risk-controls"><label className="text-muted-foreground text-xs" htmlFor="risk-model">Gemini model</label><Select value={model} onValueChange={v => { if (v === 'auto' || GEMINI_MODELS.some(m => m === v)) setModel(v as AnalysisInput['model']); }} disabled={busy}><SelectTrigger id="risk-model"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="auto">Auto · Flash-Lite → Flash</SelectItem>{GEMINI_MODELS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select>
    {context && <div className="risk-snapshot"><span>History: {context.history.from.slice(0,10)} – {context.history.to.slice(0,10)}</span><span>{context.history.bars} bars · Stats cached {context.history.statsDay} UTC</span><span>Bottom Buy: {context.stats.buy.wins}/{context.stats.buy.wins + context.stats.buy.losses} closed · Top Sell: {context.stats.sell.wins}/{context.stats.sell.wins + context.stats.sell.losses} closed</span><span>Target ±{(context.stats.target * 100).toFixed(0)}% · {context.stats.lookahead} bars</span><span>{context.tune ? `Auto-Tune candidate: pivot ${context.tune.pivLen} · band ${context.tune.bandMult} · ${(context.tune.winRate * 100).toFixed(1)}% (${context.tune.closed} closed)` : 'Auto-Tune: not run'}</span></div>}
    <Button onClick={() => void run()} disabled={busy || !context}>{busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}{busy ? 'Analyzing…' : result ? 'Analyze again' : 'Analyze tradeoffs'}</Button></div>
    {error && <p className="risk-error" role="alert">{error}</p>}
    <div className="risk-results" aria-live="polite">{result ? <><p className="risk-source">{result.model} · {new Date(result.generatedAt).toLocaleTimeString()}</p>{([['summary', 'Historical assessment'], ['reliability', 'Sample reliability'], ['tradeoffs', 'Speed vs. false alarms'], ['regime', 'Market regime risk'], ['overfitting', 'Overfitting & validation'], ['followUp', 'Your question']] as const).map(([key, title]) => result.analysis[key] ? <section className="risk-section" key={key}><h3>{title}</h3><p>{result.analysis[key]}</p></section> : null)}</> : <p className="text-muted-foreground text-sm">{context ? 'No analysis requested yet.' : 'Load real market data to analyze historical results.'}</p>}</div>
    <form className="risk-followup" onSubmit={e => { e.preventDefault(); void run(); }}><label htmlFor="risk-question">Ask about this setup</label><Textarea id="risk-question" value={question} onChange={e => setQuestion(e.target.value)} maxLength={1000} rows={3} placeholder="What are the risks with this sample size?" disabled={busy} /><Button type="submit" variant="secondary" disabled={busy || !context || !question.trim()}><Send size={14} />Ask Gemini</Button><p>Historical analysis, not financial advice. No live news access. Google quotas and charges may apply; backup models can also be unavailable.</p></form>
  </section>;
}