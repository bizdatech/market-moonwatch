import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIVE_INTERVALS, parseLiveInterval, startLiveRefresh, mainAutoRefreshAllowed } from './liveRefresh';

afterEach(() => vi.useRealTimers());
describe('Live refresh rules', () => {
  it('keeps leveraged ETFs and Twelve Data manual while regular Alpaca stocks poll', () => {
    const now = new Date('2026-11-23T15:00:00Z');
    expect(mainAutoRefreshAllowed('AMA', 'Twelve Data (ETF)', now)).toBe(false);
    expect(mainAutoRefreshAllowed('AMA', 'Alpaca RTH', now)).toBe(false);
    expect(mainAutoRefreshAllowed('AMAT', 'Alpaca RTH', now)).toBe(true);
    expect(mainAutoRefreshAllowed('AMAT', 'Twelve Data Backup', now)).toBe(false);
  });
  it('supports OFF, 5s, 15s, 30s and defaults to 15s', () => {
    expect(LIVE_INTERVALS).toEqual([0, 5, 15, 30]);
    expect(parseLiveInterval(null)).toBe(15);
    expect(parseLiveInterval('0')).toBe(0);
    expect(parseLiveInterval('5')).toBe(5);
    expect(parseLiveInterval('30')).toBe(30);
    expect(parseLiveInterval('7')).toBe(15);
  });
  it.each([5, 15, 30] as const)('refreshes after exactly %s seconds', async interval => {
    vi.useFakeTimers();
    const refresh = vi.fn().mockResolvedValue(undefined);
    const stop = startLiveRefresh(interval, () => true, refresh);
    await vi.advanceTimersByTimeAsync(interval * 1000 - 1);
    expect(refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
  });
  it('OFF schedules no updates or visibility refresh', async () => {
    vi.useFakeTimers();
    const refresh = vi.fn().mockResolvedValue(undefined);
    const stop = startLiveRefresh(0, () => true, refresh);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(60000);
    expect(refresh).not.toHaveBeenCalled();
    stop();
  });
  it('pauses while hidden and refreshes once immediately on return', async () => {
    vi.useFakeTimers();
    let state: DocumentVisibilityState = 'hidden';
    const visibility = { get visibilityState() { return state; }, addEventListener: document.addEventListener.bind(document), removeEventListener: document.removeEventListener.bind(document) };
    const refresh = vi.fn().mockResolvedValue(undefined);
    const stop = startLiveRefresh(15, () => true, refresh, visibility);
    await vi.advanceTimersByTimeAsync(30000);
    expect(refresh).not.toHaveBeenCalled();
    state = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
    await vi.advanceTimersByTimeAsync(30000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it('does not poll closed markets or overlap pending requests', async () => {
    vi.useFakeTimers();
    let allowed = false;
    let finish: (() => void) | undefined;
    const refresh = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const stop = startLiveRefresh(5, () => allowed, refresh);
    await vi.advanceTimersByTimeAsync(5000);
    expect(refresh).not.toHaveBeenCalled();
    allowed = true;
    await vi.advanceTimersByTimeAsync(20000);
    expect(refresh).toHaveBeenCalledTimes(1);
    finish?.();
    await vi.advanceTimersByTimeAsync(5000);
    expect(refresh).toHaveBeenCalledTimes(2);
    stop();
    finish?.();
  });
});