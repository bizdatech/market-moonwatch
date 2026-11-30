import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { readQuota, TD_QUOTA_EVENT, type Quota } from '@/lib/twelveQuota';
export function QuotaBadge() {
  const [quota, setQuota] = useState<Quota | null>(null);
  useEffect(() => {
    const update = (event?: Event) => setQuota(event instanceof CustomEvent ? event.detail as Quota : readQuota());
    update(); window.addEventListener(TD_QUOTA_EVENT, update); window.addEventListener('storage', update);
    const timer = setInterval(update, 60000);
    return () => { clearInterval(timer); window.removeEventListener(TD_QUOTA_EVENT, update); window.removeEventListener('storage', update); };
  }, []);
  if (!quota) return null;
  return <span role="status" className={`quota-badge ${quota.warning ? 'warning' : ''}`} title="Estimated Twelve Data requests on this device/site. Free-plan reference: 800/day, resets 00:00 UTC (8 AM MYT). Other devices and external usage are not included.">
    {quota.warning && <AlertTriangle size={12} />}TD ~{quota.used}/{quota.limit}<span>{quota.warning ? ` · ~${quota.remaining} left · resets 00:00 UTC` : ' · device estimate'}</span>
  </span>;
}