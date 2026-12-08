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
