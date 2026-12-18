import { useEffect, useState } from 'react';
import { Bell, BellRing, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ALERTS_STORAGE, makeAlert, parseAlerts, splitAlerts, type PriceAlert } from '@/lib/priceAlerts';

function beep() {
  try { const ctx = new AudioContext(); const osc = ctx.createOscillator(); const gain = ctx.createGain(); osc.frequency.value = 880; gain.gain.value = 0.15; osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.35); osc.onended = () => void ctx.close(); } catch { /* sound unavailable */ }
}
function announce(alert: PriceAlert, price: number) {
  const title = `${alert.symbol} ${alert.direction === 'above' ? 'rose to' : 'fell to'} ${alert.target}`;
  const body = `Last price ${price.toFixed(2)}`;
  toast(title, { description: body, duration: 30000 });
  beep();
  // Some phones refuse page-created notifications; the in-app banner and sound above still fire.
  try { if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body, icon: '/icon-192.png' }); } catch { /* in-app banner only */ }
}

/** Alerts stay on this device and are checked against the price of the chart currently shown. */
export function PriceAlerts({ symbol, price }: { symbol: string; price: number | null }) {
  const [alerts, setAlerts] = useState<PriceAlert[]>([]); const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState(''); const [permission, setPermission] = useState<string>('unsupported');
  useEffect(() => { try { setAlerts(parseAlerts(localStorage.getItem(ALERTS_STORAGE))); } catch { /* session only */ } if ('Notification' in window) setPermission(Notification.permission); setReady(true); }, []);
  const persist = (next: PriceAlert[]) => { setAlerts(next); try { localStorage.setItem(ALERTS_STORAGE, JSON.stringify(next)); } catch { /* session only */ } };
  useEffect(() => {
    if (!ready || price === null) return;
    const { hit, rest } = splitAlerts(alerts, symbol, price);
    if (!hit.length) return;
    persist(rest); hit.forEach(a => announce(a, price));
  }, [ready, alerts, symbol, price]); // eslint-disable-line react-hooks/exhaustive-deps
  const target = Number(draft); const valid = draft.trim() !== '' && Number.isFinite(target) && target > 0 && price !== null && target !== price;
  const add = () => { if (!valid || price === null) return; persist([...alerts, makeAlert(symbol, target, price, `${Date.now()}-${alerts.length}`)]); setDraft(''); };
  const mine = alerts.filter(a => a.symbol === symbol); const others = alerts.filter(a => a.symbol !== symbol);
  const row = (a: PriceAlert) => <li key={a.id} className="flex items-center justify-between gap-2 font-mono text-[11px]"><span><span className="text-muted-foreground">{a.symbol}</span> {a.direction === 'above' ? '▲ rises to' : '▼ falls to'} <span className="text-foreground">{a.target}</span></span><Button variant="ghost" size="icon" className="h-6 w-6" aria-label={`Delete ${a.symbol} alert at ${a.target}`} onClick={() => persist(alerts.filter(x => x.id !== a.id))}><Trash2 size={12} /></Button></li>;
  return <Popover>
    <PopoverTrigger asChild><Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Price alerts" title="Price alerts">{mine.length ? <BellRing size={13} className="text-gold" /> : <Bell size={13} className="text-muted-foreground" />}</Button></PopoverTrigger>
    <PopoverContent align="start" className="w-72 space-y-3 bg-background text-xs">
      <div className="font-semibold">Price alert · {symbol}</div>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); add(); }}>
        <Input aria-label="Alert price" inputMode="decimal" placeholder={price !== null ? `e.g. ${price.toFixed(2)}` : 'Waiting for price'} value={draft} onChange={e => setDraft(e.target.value)} className="h-8 font-mono text-xs" />
        <Button type="submit" size="sm" disabled={!valid}>Add</Button>
      </form>
      {mine.length > 0 && <ul className="space-y-1">{mine.map(row)}</ul>}
      {others.length > 0 && <div><div className="mb-1 text-[10px] text-muted-foreground">Other symbols — checked when you open their chart</div><ul className="space-y-1">{others.map(row)}</ul></div>}
      {permission === 'default' && <Button variant="outline" size="sm" className="w-full" onClick={() => void Notification.requestPermission().then(setPermission)}>Turn on device notifications</Button>}
      <p className="text-[10px] leading-relaxed text-muted-foreground">Fires once with a banner and sound while this chart is open and updating. Saved on this device only.</p>
    </PopoverContent>
  </Popover>;
}
