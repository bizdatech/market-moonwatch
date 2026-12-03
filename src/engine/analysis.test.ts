import { describe, expect, it } from "vitest";
import { confirmation, summarizeSignals, vwapSeries, vwapState } from "./analysis";
import { aggregateET, type Bar } from "@/services/marketData";

const bar = (time: number, close: number, volume = 100, open = close): Bar => ({ time, open, high: Math.max(open, close) + 0.1, low: Math.min(open, close) - 0.1, close, volume });
// 2026-12-02 09:30 ET = 14:30 UTC (EST)
const t0 = Date.UTC(2026, 11, 2, 14, 30) / 1000;

describe("VWAP", () => {
  it("resets each US Eastern day and is volume weighted", () => {
    const bars = [bar(t0, 10, 100), bar(t0 + 900, 12, 300), bar(t0 + 86400, 20, 50)];
    const v = vwapSeries(bars);
    expect(v[2]?.newSession).toBe(true);
    expect(v[2]?.value).toBeCloseTo((20 + 0.1 - 0.1 + 0) / 1 , 0);
    expect(v[1]!.value).toBeGreaterThan(11);
  });
  it("reports reclaimed after a close below VWAP, above when never below", () => {
    const reclaimed = [bar(t0, 10, 1000), bar(t0 + 900, 9, 1000), bar(t0 + 1800, 11.5, 10)];
    expect(vwapState(reclaimed).state).toBe("reclaimed");
    const above = [bar(t0, 10, 1000), bar(t0 + 900, 10.5, 1000), bar(t0 + 1800, 11, 1000)];
    expect(vwapState(above).state).toBe("above");
    const below = [bar(t0, 10, 1000), bar(t0 + 900, 9, 1000)];
    expect(vwapState(below).state).toBe("below");
  });
});

describe("aggregateET", () => {
  it("anchors 4H candles at 04:00 ET", () => {
    const four = Date.UTC(2026, 11, 2, 9, 0) / 1000; // 04:00 ET
    const bars = [0, 1, 2, 3, 4].map((h) => bar(four + h * 3600, 10 + h, 10));
    const out = aggregateET(bars, 4);
    expect(out).toHaveLength(2);
    expect(out[0]!.time).toBe(four);
    expect(out[0]!.volume).toBe(40);
    expect(out[1]!.time).toBe(four + 4 * 3600);
  });
});

describe("confirmation", () => {
  const sum = (trend: "UPTREND" | "DOWNTREND", smi = false, bb = false) => ({ trend, last: null, smartMoneyIn: smi, bottomBuyRecent: bb, price: 1, change: 0 });
  it("needs Daily+4H up, 1h Smart Money In or Bottom Buy, and VWAP held", () => {
    expect(confirmation(sum("UPTREND"), sum("UPTREND"), sum("DOWNTREND", true), "reclaimed").confirmed).toBe(true);
    expect(confirmation(sum("UPTREND"), sum("DOWNTREND"), sum("DOWNTREND", true), "reclaimed").score).toBe(2);
    expect(confirmation(sum("UPTREND"), sum("UPTREND"), sum("UPTREND"), "below").score).toBe(1);
  });
  it("handles an empty engine", () => {
    expect(summarizeSignals(null, []).trend).toBeNull();
  });
});
