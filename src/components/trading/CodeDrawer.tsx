import { useEffect, useState } from 'react';
import { Code2, Copy, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { defaultSettings, type Settings } from '@/engine/bizTrendEngine';
export const RULES_STORAGE = 'biz_custom_rules_v1';
export const PINE_STORAGE = 'biz_pine_source_v24';
export type Overrides = Partial<Pick<Settings, 'len' | 'bandMult' | 'arrowMult' | 'srMergeATR' | 'srHalfHeightATR' | 'volMult' | 'pivLen' | 'minConfluence' | 'adxThreshold' | 'warnATR' | 'customFilter'>>;
const fields: { key: keyof Overrides; label: string; step: number }[] = [{ key: 'len', label: 'len', step: 1 }, { key: 'bandMult', label: 'bandMult', step: .05 }, { key: 'arrowMult', label: 'arrowMult', step: .05 }, { key: 'srMergeATR', label: 'srMergeATR', step: .05 }, { key: 'srHalfHeightATR', label: 'srHalfHeightATR', step: .05 }, { key: 'volMult', label: 'volMult', step: .1 }, { key: 'pivLen', label: 'pivLen', step: 1 }, { key: 'minConfluence', label: 'minConfluence', step: 1 }, { key: 'adxThreshold', label: 'adxThresh', step: 1 }, { key: 'warnATR', label: 'warnATR', step: .1 }];
export function loadOverrides(): Overrides { try { return JSON.parse(localStorage.getItem(RULES_STORAGE) || '{}') as Overrides; } catch { return {}; } }
export function CodeDrawer({ open, onClose, settings, onApply }: { open: boolean; onClose: () => void; settings: Settings; onApply: (o: Overrides) => void }) {
  const [tab, setTab] = useState<'rules' | 'pine'>('rules');
  const [draft, setDraft] = useState<Overrides>({}); const [pine, setPine] = useState('');
  useEffect(() => { if (!open) return; const o = loadOverrides(); setDraft(Object.fromEntries(fields.map(f => [f.key, o[f.key] ?? settings[f.key]]).concat([['customFilter', o.customFilter ?? settings.customFilter]]))); try { setPine(localStorage.getItem(PINE_STORAGE) ?? ''); } catch { /* ignore */ } }, [open, settings]);
  if (!open) return null;
  const apply = () => { if (draft.customFilter?.trim()) { try { new Function('bar', 'state', draft.customFilter); } catch (e) { toast.error(`Filter has a syntax error: ${e instanceof Error ? e.message : ''}`); return; } } try { localStorage.setItem(RULES_STORAGE, JSON.stringify(draft)); } catch { /* ignore */ } onApply(draft); toast.success('Applied to chart'); };
  const reset = () => { try { localStorage.removeItem(RULES_STORAGE); } catch { /* ignore */ } const d = Object.fromEntries(fields.map(f => [f.key, defaultSettings[f.key]]).concat([['customFilter', '']])) as Overrides; setDraft(d); onApply(d); toast('Default rules restored'); };
  const savePine = (v: string) => { setPine(v); try { localStorage.setItem(PINE_STORAGE, v); } catch { /* ignore */ } };
  const copyPrompt = async () => { const prompt = `Sync my Biz x Trend v2.4 web engine (src/engine/bizTrendEngine.ts) with this Pine Script exactly. Keep the chart UI, TREND line, bands, Biz Zones, Auto Fibs and dashboard intact; only align the math.\n\nCurrent overrides: ${JSON.stringify(draft)}\n\n\`\`\`pine\n${pine}\n\`\`\``; try { await navigator.clipboard.writeText(prompt); toast.success('AI sync prompt copied'); } catch { toast.error('Clipboard unavailable'); } };
  return <aside className="code-drawer" aria-label="Pine and strategy editor">
    <div className="panel-heading"><h2 className="flex items-center gap-2"><Code2 size={13} className="text-primary" /> PINE / CODE</h2><Button variant="ghost" size="icon" aria-label="Close code drawer" onClick={onClose}><X size={14} /></Button></div>
    <div className="flex gap-1 px-3 pt-2"><Button size="sm" variant={tab === 'rules' ? 'secondary' : 'ghost'} onClick={() => setTab('rules')}>Live Strategy Overrides</Button><Button size="sm" variant={tab === 'pine' ? 'secondary' : 'ghost'} onClick={() => setTab('pine')}>Pine Source Vault</Button></div>
    {tab === 'rules' ? <div className="p-3"><div className="settings-grid">{fields.map(f => <label key={f.key}>{f.label}<input type="number" step={f.step} value={Number(draft[f.key] ?? 0)} onChange={e => setDraft({ ...draft, [f.key]: Number(e.target.value) })} /></label>)}</div>
      <label className="mt-3 block text-[11px] text-muted-foreground">customFilter(bar, state) — function body, return false to hide a BUY/SELL signal<textarea className="code-area" rows={5} spellCheck={false} value={draft.customFilter ?? ''} placeholder={"// state: { side, index, mid, atr, buy, sell }\nreturn bar.volume > 0;"} onChange={e => setDraft({ ...draft, customFilter: e.target.value })} /></label>
      <div className="mt-3 flex justify-between"><Button size="sm" variant="ghost" onClick={reset}>Reset Default</Button><Button size="sm" onClick={apply}>Apply to Chart</Button></div></div>
    : <div className="p-3"><textarea className="code-area" rows={16} spellCheck={false} value={pine} placeholder="// Paste your full Biz x Trend v2.4 Pine Script here. Saved on this device." onChange={e => savePine(e.target.value)} /><div className="mt-3 flex justify-between text-[10px] text-muted-foreground"><span>{pine.length} chars · auto-saved</span><Button size="sm" variant="outline" onClick={() => void copyPrompt()}><Copy size={12} />Copy AI Sync Prompt</Button></div></div>}
  </aside>;
}
