export const TD_DAILY_LIMIT = 800;
export const TD_WARNING_REMAINING = 80;
export const TD_QUOTA_EVENT = 'biz-td-quota';
const STORAGE = 'biz-td-usage-v1';
export type Quota = { day: string; used: number; limit: number; remaining: number; resetAt: number; warning: boolean };
export function quotaSnapshot(used = 0, now = new Date()): Quota {
  const day = now.toISOString().slice(0, 10);
  const remaining = Math.max(0, TD_DAILY_LIMIT - used);
  return { day, used, limit: TD_DAILY_LIMIT, remaining, resetAt: Date.parse(`${day}T00:00:00Z`) + 86400000, warning: remaining <= TD_WARNING_REMAINING };
}
export function readQuota(now = new Date()): Quota {
  const empty = quotaSnapshot(0, now);
  if (typeof window === 'undefined') return empty;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE) ?? 'null');
    if (saved && typeof saved === 'object' && 'day' in saved && saved.day === empty.day && 'used' in saved && typeof saved.used === 'number' && Number.isFinite(saved.used) && saved.used >= 0) return quotaSnapshot(Math.floor(saved.used), now);
  } catch { /* Storage may be disabled. */ }
  return empty;
}
// Conservative request estimate for this origin/device only, not account-wide provider usage.
export function recordTwelveRequest(now = new Date()): Quota {
  const next = quotaSnapshot(readQuota(now).used + 1, now);
  if (typeof window !== 'undefined') {
    try { localStorage.setItem(STORAGE, JSON.stringify({ day: next.day, used: next.used })); } catch { /* session display still updates */ }
    window.dispatchEvent(new CustomEvent(TD_QUOTA_EVENT, { detail: next }));
  }
  return next;
}