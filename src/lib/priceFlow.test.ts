import { describe, expect, it } from "vitest";
import { buildSeries, breadth, direction, leaders, nearestFlowPath, unlistedTags, priceChecks, sectorFlow, sectorStocks, windowSeries, FLAT_BAND, type FlowSeries } from "./priceFlow";

const mk = (symbol: string, sector: string, closes: (number | null)[], prev = 100): FlowSeries => {
  const s = buildSeries(symbol, sector, prev, closes.map((_, i) => 1000 + i * 1800), closes);
  if (!s) throw new Error("no series");
  return s;
};

describe("price flow", () => {
  it("shows eight per side and reserves tags for unlisted stocks", () => {
    const rows = Array.from({ length: 24 }, (_, i) => mk(`S${i}`, "X", [100, 100 + (i < 12 ? i + 1 : -(i - 11))]));
    const top = leaders(rows, 8);
    expect(top.bulls).toHaveLength(8);
    expect(top.bears).toHaveLength(8);
    const tags = unlistedTags(rows, 8);
    expect(tags).toHaveLength(8);
    expect(tags.every(s => ![...top.bulls, ...top.bears].some(t => t.symbol === s.symbol))).toBe(true);
  });
  it("selects curves beyond the old cutoff using screen pixels and rejects distant taps", () => {
    const paths = new Map([["AAA", [{ x: 640, y: 150 }, { x: 800, y: 168 }, { x: 1000, y: 20 }]]]);
    expect(nearestFlowPath(paths, { x: 450, y: 47 }, { x: 0.5, y: 0.5 })).toBe("AAA");
    expect(nearestFlowPath(paths, { x: 450, y: 200 }, { x: 0.5, y: 0.5 })).toBeNull();
  });
  it("measures every point from the first price of the session and skips missing bars", () => {
    const s = mk("AAA", "Tech", [100, null, 102, 101]);
    expect(s.pct).toEqual([0, 2, 1]);
    expect(s.times).toHaveLength(3);
    expect(buildSeries("BBB", "Tech", 100, [1, 2], [null, 50])).toBeNull();
  });
  it("treats moves inside the flat band as flat", () => {
    expect(direction(FLAT_BAND)).toBe("flat");
    expect(direction(0.2)).toBe("bull");
    expect(direction(-0.2)).toBe("bear");
    expect(breadth([mk("A", "X", [100, 101]), mk("B", "X", [100, 99]), mk("C", "X", [100, 100.1])])).toEqual({ up: 1, down: 1, flat: 1 });
  });
  it("ranks industries by median so one runaway stock does not decide", () => {
    const rows = sectorFlow([mk("A", "Energy", [100, 120]), mk("B", "Energy", [100, 99]), mk("C", "Energy", [100, 99]), mk("D", "Tech", [100, 101]), mk("E", "Tech", [100, 102])]);
    expect(rows.map((r) => r.sector)).toEqual(["Tech", "Energy"]);
    expect(rows[1]?.median).toBeCloseTo(-1);
  });
  it("lists all stocks in a selected industry from top gainer to biggest loser, including flat stocks", () => {
    const rows = [mk("FLAT", "Semis", [100, 100.05]), mk("DOWN", "Semis", [100, 98]), mk("UP", "Semis", [100, 103]), mk("OTHER", "Energy", [100, 110])];
    expect(sectorStocks(rows, "Semis").map((s) => s.symbol)).toEqual(["UP", "FLAT", "DOWN"]);
  });
  it("names only real movers as leaders, strongest first", () => {
    const { bulls, bears } = leaders([mk("A", "X", [100, 103]), mk("B", "X", [100, 101]), mk("C", "X", [100, 100.05]), mk("D", "X", [100, 96]), mk("E", "X", [100, 99])], 2);
    expect(bulls.map((s) => s.symbol)).toEqual(["A", "B"]);
    expect(bears.map((s) => s.symbol)).toEqual(["D", "E"]);
  });
  it("re-measures a shorter window from the first price inside it", () => {
    const w = windowSeries(mk("A", "X", [100, 110, 121, 108.9]), 3600);
    expect(w?.open).toBeCloseTo(110);
    expect(w?.pct[0]).toBe(0);
    expect(w?.pct[1]).toBeCloseTo(10);
    expect(w?.pct[2]).toBeCloseTo(-1);
    expect(windowSeries(mk("B", "X", [100, 101]), 600)).toBeNull();
  });
  it("passes all four price checks only when price, last hour, industry and hold agree", () => {
    const strong = mk("A", "X", [100, 100.5, 101, 101.5, 102], 99);
    expect(priceChecks(strong, 0.8).passed).toBe(4);
    const fading = mk("B", "X", [100, 104, 103, 102, 101], 102);
    const r = priceChecks(fading, -0.5);
    expect(r.passed).toBe(0);
  });
});
