import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSessionTicker } from './useSessionTicker';

afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); });

it('restores independent stock and crypto selections after leaving their pages', () => {
  const stock = renderHook(() => useSessionTicker('stocks'));
  act(() => stock.result.current[1]('SPOT'));
  stock.unmount();
  const crypto = renderHook(() => useSessionTicker('crypto'));
  act(() => crypto.result.current[1]('ETHUSDT'));
  crypto.unmount();
  expect(renderHook(() => useSessionTicker('stocks')).result.current[0]).toBe('SPOT');
  expect(renderHook(() => useSessionTicker('crypto')).result.current[0]).toBe('ETHUSDT');
});

it('uses existing defaults in a fresh session and never writes permanent storage', () => {
  const write = vi.spyOn(Storage.prototype, 'setItem');
  expect(renderHook(() => useSessionTicker('stocks')).result.current[0]).toBe('AXTI');
  const crypto = renderHook(() => useSessionTicker('crypto'));
  expect(crypto.result.current[0]).toBe('BTCUSDT');
  act(() => crypto.result.current[1]('ETHUSDT'));
  expect(write.mock.instances).toEqual([sessionStorage]);
  cleanup();
  sessionStorage.clear();
  expect(renderHook(() => useSessionTicker('crypto')).result.current[0]).toBe('BTCUSDT');
});

it('honors a stock opened explicitly from Flow instead of the remembered stock', () => {
  sessionStorage.setItem('biz-trend-session-symbol-v1:stocks', 'SPOT');
  const opened = renderHook(() => useSessionTicker('stocks', 'NVDA'));
  expect(opened.result.current[0]).toBe('NVDA');
  opened.unmount();
  expect(renderHook(() => useSessionTicker('stocks')).result.current[0]).toBe('NVDA');
});

it('ignores invalid stored symbols and remains usable when storage is blocked', () => {
  sessionStorage.setItem('biz-trend-session-symbol-v1:stocks', 'BTCUSDT');
  expect(renderHook(() => useSessionTicker('stocks')).result.current[0]).toBe('AXTI');
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  const stock = renderHook(() => useSessionTicker('stocks'));
  act(() => stock.result.current[1]('SPOT'));
  expect(stock.result.current[0]).toBe('SPOT');
  expect(stock.result.current[2]).toBe(true);
});