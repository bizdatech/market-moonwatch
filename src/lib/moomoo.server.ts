import { numeric, record, selectContracts, optionWalls, nearestMaxPain, type MoomooReadings } from './moomoo';

export async function loadMoomooReadings(symbol: string, price: number, access: string): Promise<MoomooReadings> {
  const result: MoomooReadings = { symbol, connected: true, capital: [], capitalAt: null, calls: null, puts: null, iv: null, expiry: null, putFloor: null, callWall: null, maxPain: null, contractsRequested: 0, contractsReturned: 0, loadedAt: Date.now() };
  const errors: string[] = [];
  async function read(path: string, codes?: string[], optional = false) {
    try {
      const res = await fetch(`https://webapi.moomoo.com/api/v1.0/quote/${path}`, {
        method: codes ? 'POST' : 'GET', headers: { Authorization: `Bearer ${access}`, ...(codes ? { 'Content-Type': 'application/json' } : {}) },
        ...(codes ? { body: JSON.stringify({ code_list: codes }) } : {}), signal: AbortSignal.timeout(12000),
      });
      if (res.status === 401) { result.connected = false; throw new Error('reconnect'); }
      const body = record(await res.json());
      if (!res.ok || body['ret_code'] !== 0) {
        if (body['ret_code'] === -1 || body['ret_code'] === -2) result.connected = false;
        throw new Error('unavailable');
      }
      return record(body['data']);
    } catch { if (!optional) errors.push('unavailable'); return {}; }
  }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const [capital, stats, chain, pain] = await Promise.all([
    read(`US.${symbol}/capital-distribution`), read(`US.${symbol}/option-chain-statistic`),
    read(`US.${symbol}/option-chain?start=${today}&filter_standard=STANDARD`),
    read(`US.${symbol}/option-max-pain?only_max_pain=true`, undefined, true),
  ]);
  result.maxPain = nearestMaxPain(pain['chains']);
  result.capital = ([['Super-large', 'super'], ['Large', 'big'], ['Medium', 'mid'], ['Small', 'small']] as const).map(([label, key]) => {
    const incoming = numeric(capital[`capital_in_${key}`]), outgoing = numeric(capital[`capital_out_${key}`]);
    return { label, net: incoming !== null && outgoing !== null ? incoming - outgoing : null };
  });
  result.capitalAt = numeric(capital['update_time']); result.iv = numeric(stats['underlying_iv']);
  const items = Array.isArray(stats['items']) ? stats['items'].map(record) : [];
  const total = (key: string) => { const nums = items.map(i => numeric(i[key])).filter((n): n is number => n !== null); return nums.length ? nums.reduce((a, b) => a + b, 0) : null; };
  result.calls = total('call_volume'); result.puts = total('put_volume');
  const contracts = selectContracts(chain['option_chain'], price, today);
  result.contractsRequested = contracts.length; result.expiry = contracts[0]?.expiry ?? null;
  if (contracts.length && result.connected) {
    const snapshot = await read('snapshot', contracts.map(c => c.code));
    Object.assign(result, optionWalls(contracts, snapshot['snapshot_list']));
  }
  if (errors.length) result.error = result.connected ? 'Some readings are unavailable. Check Moomoo US quote permissions, then try again.' : 'Moomoo sign-in expired. Reconnect to load readings.';
  return result;
}
