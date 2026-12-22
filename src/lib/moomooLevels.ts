// Small shared store: the Moomoo panel publishes levels, the chart draws them.
export type MoomooLevels = { putFloor: number | null; callWall: number | null; maxPain: number | null };

const KEY = 'moomoo-levels-on-chart';
const bySymbol = new Map<string, MoomooLevels>();
const listeners = new Set<() => void>();
let enabled: boolean | null = null;

const notify = () => listeners.forEach(fn => fn());

export function getLevelsEnabled(): boolean {
  if (enabled === null) {
    try { enabled = window.localStorage.getItem(KEY) !== 'off'; } catch { enabled = true; }
  }
  return enabled;
}

export function setLevelsEnabled(value: boolean) {
  enabled = value;
  try { window.localStorage.setItem(KEY, value ? 'on' : 'off'); } catch { /* Storage can be unavailable. */ }
  notify();
}

export function setMoomooLevels(symbol: string, levels: MoomooLevels) {
  bySymbol.set(symbol, levels);
  notify();
}

export function getMoomooLevels(symbol: string): MoomooLevels | null {
  return getLevelsEnabled() ? bySymbol.get(symbol) ?? null : null;
}

export function subscribeMoomooLevels(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
