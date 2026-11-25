import { DEFAULT_ALPACA_KEY_ID, DEFAULT_ALPACA_SECRET_KEY, DEFAULT_TWELVE_DATA_KEY } from '@/config/defaultKeys';
export type ApiKeys = { alpacaId: string; alpacaSecret: string; twelve: string };
export const KEY_STORAGE = { alpacaId: 'biz_alpaca_key_id', alpacaSecret: 'biz_alpaca_secret', twelve: 'biz_td_key' } as const;
const LEGACY_SETTINGS = ['biz_trend_settings_v24', 'biz-trend-settings-v1', 'biz_trend_settings'];
const read = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };
export function getApiKeys(): ApiKeys {
  if (typeof window === 'undefined') return { alpacaId: '', alpacaSecret: '', twelve: '' };
  let twelve = read(KEY_STORAGE.twelve);
  if (!twelve) for (const k of LEGACY_SETTINGS) { try { const v = JSON.parse(read(k) || '{}')?.apiKey; if (typeof v === 'string' && v) { twelve = v; write(KEY_STORAGE.twelve, v); break; } } catch { /* ignore */ } }
  if (!twelve && DEFAULT_TWELVE_DATA_KEY) { twelve = DEFAULT_TWELVE_DATA_KEY; write(KEY_STORAGE.twelve, twelve); }
  let alpacaId = read(KEY_STORAGE.alpacaId); let alpacaSecret = read(KEY_STORAGE.alpacaSecret);
  if (!alpacaId && DEFAULT_ALPACA_KEY_ID) { alpacaId = DEFAULT_ALPACA_KEY_ID; write(KEY_STORAGE.alpacaId, alpacaId); }
  if (!alpacaSecret && DEFAULT_ALPACA_SECRET_KEY) { alpacaSecret = DEFAULT_ALPACA_SECRET_KEY; write(KEY_STORAGE.alpacaSecret, alpacaSecret); }
  return { alpacaId, alpacaSecret, twelve };
}
export function saveApiKeys(keys: ApiKeys) { (Object.keys(KEY_STORAGE) as (keyof ApiKeys)[]).forEach(k => write(KEY_STORAGE[k], keys[k].trim())); }
