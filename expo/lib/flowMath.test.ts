import { describe, expect, it } from "bun:test";

import { buildFlowSeries, computeLeaders, computeSectors, direction, lastPct, windowFlowSeries } from "./flowMath";
import { formatPct, formatPrice } from "./format";

describe("BizTrend mobile Flow & formatting", () => {
  it("ranks sectors by median move and keeps flat 0% stocks in the sector list", () => {
    const nvda = buildFlowSeries("NVDA", "Semiconductors", 100, [1000, 1300], [100, 103]);
    const amd = buildFlowSeries("AMD", "Semiconductors", 100, [1000, 1300], [100, 100.05]);
    const xom = buildFlowSeries("XOM", "Energy", 100, [1000, 1300], [100, 98]);
    const list = [nvda, amd, xom].filter((x): x is NonNullable<typeof x> => x !== null);

    const sectors = computeSectors(list);
    expect(sectors[0]?.sector).toBe("Semiconductors");
    expect(sectors[0]?.stocks.map((s) => s.symbol)).toEqual(["NVDA", "AMD"]);
    expect(sectors[0]?.flat).toBe(1);
    expect(direction(lastPct(amd!))).toBe("flat");

    const movers = computeLeaders(list, 8);
    expect(movers.bulls.map((s) => s.symbol)).toEqual(["NVDA"]);
    expect(movers.bears.map((s) => s.symbol)).toEqual(["XOM"]);
  });

  it("re-measures windowed series from the first price inside the window", () => {
    const s = buildFlowSeries("AAPL", "Hardware", 100, [0, 3600, 4200], [100, 102, 104.04]);
    const w = windowFlowSeries(s!, 900);
    expect(w).not.toBeNull();
    expect(Math.round(lastPct(w!) * 100) / 100).toBe(2);
  });

  it("formats prices and percentages consistently", () => {
    expect(formatPrice(94120.5)).toBe("$94,120.50");
    expect(formatPrice(26.59)).toBe("$26.59");
    expect(formatPrice(0.0842)).toBe("$0.0842");
    expect(formatPct(2.45)).toBe("+2.45%");
    expect(formatPct(-1.2)).toBe("-1.20%");
  });
});