import { describe, expect, it } from "vitest";
import { signalStats } from "./signalStats";

const bar = (time: number, low: number, high: number, close: number) => ({ time, open: close, high, low, close, volume: 1 });

describe("signalStats", () => {
  it("counts a BOTTOM BUY as a win when +3% is hit before the low breaks", () => {
    const bars = [bar(0, 9, 11, 10), bar(1, 9.5, 10.2, 10), bar(2, 9.8, 10.4, 10.3), bar(3, 9.6, 10, 9.7)];
    const r = signalStats(bars, [{ time: 0, price: 9, text: "BOTTOM BUY 9.00", kind: "up" }], 1);
    expect(r.buy).toMatchObject({ wins: 1, losses: 0, winRate: 1 });
  });
  it("counts a BOTTOM BUY as a loss when the low breaks first", () => {
    const bars = [bar(0, 9, 11, 10), bar(1, 9.5, 10.2, 10), bar(2, 8.5, 10.1, 9), bar(3, 8, 11, 10.5)];
    const r = signalStats(bars, [{ time: 0, price: 9, text: "BOTTOM BUY 9.00", kind: "up" }], 1);
    expect(r.buy).toMatchObject({ wins: 0, losses: 1, winRate: 0 });
  });
});

import { pickBest } from "./signalStats";
const fake = (wins: number, losses: number) => ({ buy: { total: wins + losses, wins, losses, open: 0, winRate: 0, avgMove: 0 }, sell: { total: 0, wins: 0, losses: 0, open: 0, winRate: 0, avgMove: 0 }, target: 0.03, lookahead: 30 });
describe("pickBest", () => {
  it("picks the highest win rate among settings with at least 5 scored signals", () => {
    const r = pickBest([{ pivLen: 3, bandMult: 1.5 }, { pivLen: 5, bandMult: 1.5 }, { pivLen: 6, bandMult: 2 }], c => c.pivLen === 3 ? fake(6, 4) : c.pivLen === 5 ? fake(7, 1) : fake(3, 0));
    expect(r).toMatchObject({ pivLen: 5, winRate: 7 / 8 });
  });
  it("returns nothing when no setting has 5 scored signals", () => {
    expect(pickBest([{ pivLen: 3, bandMult: 1.5 }], () => fake(2, 1))).toBeNull();
  });
});

import { isBullishDivergence } from "./bizTrendEngine";
describe("isBullishDivergence", () => {
  const bar = (low: number) => ({ time: 0, open: low, high: low, low, close: low, volume: 0 });
  it("flags lower price low with higher RSI low", () => {
    expect(isBullishDivergence([bar(10), bar(9)], [25, 32], 0, 1)).toBe(true);
  });
  it("rejects when RSI also makes a lower low", () => {
    expect(isBullishDivergence([bar(10), bar(9)], [30, 22], 0, 1)).toBe(false);
  });
});
