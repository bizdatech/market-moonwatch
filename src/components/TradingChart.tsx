import { useEffect, useRef, useState } from "react";
import { createChart, ColorType, LineStyle, type UTCTimestamp, type IChartApi } from "lightweight-charts";
import type { Bar } from "@/services/marketData";
import type { EngineOutput, Settings } from "@/engine/bizTrendEngine";

export type ChartCommand = "in" | "out" | "fit" | "latest";

type TrendRayLike = {
  p1: { time: number; price: number; index?: number };
  p2: { time: number; price: number; index?: number };
  color: string;
};
type ExtendedEngine = EngineOutput & { diagLines?: TrendRayLike[] };
type ExtendedZone = EngineOutput["zones"][number] & { startIndex?: number; retiredIndex?: number };
type ExtendedFib = EngineOutput["fib"][number] & { startIndex?: number };

function withAlpha(color: string, alpha: number): string {
  const m = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  return m ? `rgba(${m[1]},${m[2]},${m[3]},${alpha})` : color;
}

export function TradingChart({
  bars,
  engine,
  settings,
  chartRef,
  viewKey = "",
}: {
  bars: Bar[];
  engine: EngineOutput | null;
  settings: Settings;
  chartRef?: React.RefObject<IChartApi | null>;
  viewKey?: string;
}) {
  const [chartError, setChartError] = useState<string | null>(null);
  const latest = useRef({ bars, engine: engine as ExtendedEngine | null, settings, viewKey });
  const update = useRef<(() => void) | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    latest.current = { bars, engine: engine as ExtendedEngine | null, settings, viewKey };
    update.current?.();
  }, [bars, engine, settings, viewKey]);

  useEffect(() => {
    const element = host.current;
    const overlay = canvas.current;
    if (!element || !overlay) return;

    let chart: IChartApi | null = null;
    let frame = 0;
    let alive = true;
    let resize: ResizeObserver | null = null;

    try {
      const css = getComputedStyle(document.documentElement);
      const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const resolveColor = (token: string, fallback: string) => {
        const raw = css.getPropertyValue(token).trim() || fallback;
        if (!probe) return raw;
        try {
          probe.clearRect(0, 0, 1, 1);
          probe.fillStyle = raw;
          probe.fillRect(0, 0, 1, 1);
          const p = probe.getImageData(0, 0, 1, 1).data;
          if ((p[3] ?? 0) === 0) return fallback;
          return `rgba(${p[0]},${p[1]},${p[2]},${(p[3] ?? 255) / 255})`;
        } catch {
          return fallback;
        }
      };

      const palette = {
        chart: resolveColor("--chart", "#0b0e14"),
        background: resolveColor("--background", "#0b0e14"),
        secondary: resolveColor("--secondary", "#1b202c"),
        border: resolveColor("--border", "#252b38"),
        grid: resolveColor("--grid", "#1a1f2b"),
        muted: resolveColor("--muted-foreground", "#8a94a6"),
        up: resolveColor("--up", "#26a69a"),
        down: resolveColor("--down", "#ef5350"),
        gold: resolveColor("--gold", "#f0b90b"),
        emaFast: resolveColor("--ema-fast", "#f5c542"),
        emaSlow: resolveColor("--ema-slow", "#b0bec5"),
        emaLong: resolveColor("--ema-long", "#78909c"),
        atrBand: resolveColor("--atr-band", "#ab47bc"),
        trendUp: resolveColor("--trend-up", "#00c853"),
        trendDown: resolveColor("--trend-down", "#ff2e4c"),
        trendOutline: resolveColor("--trend-outline", "#0b0e14"),
        zoneSupport: resolveColor("--zone-support", "#26a69a"),
        zoneResistance: resolveColor("--zone-resistance", "#ef5350"),
        retired: resolveColor("--retired", "#787b86"),
      };

      const initW = element.clientWidth || element.parentElement?.clientWidth || 800;
      const initH = element.clientHeight || element.parentElement?.clientHeight || 500;

      chart = createChart(element, {
        width: initW,
        height: initH,
        layout: {
          background: { type: ColorType.Solid, color: palette.chart },
          textColor: palette.muted,
          fontSize: 10,
          fontFamily: "IBM Plex Mono",
        },
        grid: {
          vertLines: { color: palette.grid, style: LineStyle.Dotted },
          horzLines: { color: palette.grid, style: LineStyle.Dotted },
        },
        crosshair: {
          vertLine: { color: palette.muted, labelBackgroundColor: palette.secondary },
          horzLine: { color: palette.muted, labelBackgroundColor: palette.secondary },
        },
        rightPriceScale: {
          borderColor: palette.border,
          scaleMargins: { top: 0.16, bottom: 0.23 },
        },
        timeScale: {
          borderColor: palette.border,
          timeVisible: true,
          secondsVisible: false,
          rightOffset: initW > 760 ? 62 : 8,
          barSpacing: 6,
          fixLeftEdge: false,
        },
      });

      if (chartRef) chartRef.current = chart;

      const candles = chart.addCandlestickSeries({
        upColor: palette.up,
        downColor: palette.down,
        borderUpColor: palette.up,
        borderDownColor: palette.down,
        wickUpColor: palette.up,
        wickDownColor: palette.down,
        priceLineColor: palette.up,
        priceLineStyle: LineStyle.Dashed,
      });

      const volume = chart.addHistogramSeries({
        priceFormat: { type: "volume" },
        priceScaleId: "volume",
        lastValueVisible: false,
        priceLineVisible: false,
      });
      volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });

      const lineOptions = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
      const fast = chart.addLineSeries({ ...lineOptions, color: palette.emaFast, lineWidth: 1 });
      const slow = chart.addLineSeries({ ...lineOptions, color: palette.emaSlow, lineWidth: 1 });
      const long = chart.addLineSeries({ ...lineOptions, color: palette.emaLong, lineWidth: 2 });

      let currentKey: string | null = null;
      let timeIndex = new Map<number, number>();

      update.current = () => {
        try {
          if (!chart) return;
          const { bars: rawBars, engine, settings, viewKey } = latest.current;
          if (!rawBars.length || !engine) return;

          const sortedBars = [...rawBars]
            .filter((b) => Number.isFinite(b.time) && Number.isFinite(b.close))
            .sort((a, b) => a.time - b.time)
            .filter((b, i, all) => i === 0 || b.time !== all[i - 1]!.time);
          if (!sortedBars.length) return;

          timeIndex = new Map(sortedBars.map((b, i) => [b.time, i]));
          const range = chart.timeScale().getVisibleLogicalRange();

          candles.setData(sortedBars.map((b) => ({ ...b, time: b.time as UTCTimestamp })));
          volume.applyOptions({ visible: settings.volume });
          volume.setData(
            sortedBars.map((b) => ({
              time: b.time as UTCTimestamp,
              value: b.volume,
              color: withAlpha(b.close >= b.open ? palette.up : palette.down, 0.28),
            })),
          );

          for (const [series, points] of [
            [fast, engine.emas.fast],
            [slow, engine.emas.slow],
            [long, engine.emas.long],
          ] as const) {
            series.applyOptions({ visible: settings.ema });
            series.setData(points.map((b) => ({ time: b.time as UTCTimestamp, value: b.value })));
          }

          if (settings.labels) {
            const seen = new Set<number>();
            candles.setMarkers(
              engine.signals
                .filter((s) => s.text === "BUY ▲")
                .sort((a, b) => a.time - b.time)
                .filter((s) => (seen.has(s.time) ? false : (seen.add(s.time), true)))
                .map((s) => ({
                  time: s.time as UTCTimestamp,
                  position: "belowBar" as const,
                  color: palette.up,
                  shape: "arrowUp" as const,
                })),
            );
          } else {
            candles.setMarkers([]);
          }

          const rangeValid = range && range.to > 0 && range.from < sortedBars.length;
          if (currentKey === viewKey && rangeValid) {
            chart.timeScale().setVisibleLogicalRange(range);
          } else {
            chart.timeScale().resetTimeScale();
          }
          currentKey = viewKey;
          setChartError(null);
        } catch (err) {
          setChartError(err instanceof Error ? err.message : String(err));
        }
      };

      update.current();

      const ctx = overlay.getContext("2d");

      const draw = () => {
        if (!alive) return;
        try {
          const { bars, engine, settings } = latest.current;
          const w = element.clientWidth;
          const h = element.clientHeight;
          if (ctx && chart && engine && w > 0 && h > 0) {
            const dpr = window.devicePixelRatio || 1;
            const targetW = Math.round(w * dpr);
            const targetH = Math.round(h * dpr);
            if (overlay.width !== targetW || overlay.height !== targetH) {
              overlay.width = targetW;
              overlay.height = targetH;
              overlay.style.width = `${w}px`;
              overlay.style.height = `${h}px`;
            }

            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);

            const scaleW = chart.priceScale("right").width() || 58;
            const edge = Math.max(0, w - scaleW);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, edge, Math.max(0, h - 28));
            ctx.clip();

            const ts = chart.timeScale();
            const xTime = (time: number) => ts.timeToCoordinate(time as UTCTimestamp);
            const xAt = (time: number, idx?: number) => {
              const logicalIdx = idx !== undefined ? idx : timeIndex.get(time);
              if (logicalIdx !== undefined && typeof ts.logicalToCoordinate === "function") {
                const lx = ts.logicalToCoordinate(logicalIdx as never);
                if (lx !== null) return lx;
              }
              return xTime(time);
            };
            const y = (price: number) => candles.priceToCoordinate(price);

            ctx.font = '9px "IBM Plex Mono"';

            // 1. Biz S/R Zones
            if (settings.zones && engine.zones.length) {
              for (const rawZone of engine.zones) {
                const zone = rawZone as ExtendedZone;
                const rawLeft = xAt(zone.start, zone.startIndex);
                const top = y(zone.top);
                const bottom = y(zone.bottom);
                const rawRight = zone.retired !== undefined ? xAt(zone.retired, zone.retiredIndex) : edge;
                if (rawLeft === null || top === null || bottom === null || rawRight === null) continue;

                const left = Math.max(0, rawLeft);
                const right = Math.min(edge, rawRight);
                if (right <= left) continue;

                const c =
                  zone.kind === "support"
                    ? palette.zoneSupport
                    : zone.kind === "resistance"
                      ? palette.zoneResistance
                      : palette.retired;

                ctx.fillStyle = c;
                ctx.globalAlpha = zone.retired ? 0.07 : 0.13;
                ctx.fillRect(left, top, right - left, bottom - top);

                ctx.globalAlpha = zone.retired ? 0.2 : 0.55;
                ctx.strokeStyle = c;
                ctx.lineWidth = 1;
                ctx.setLineDash([]);
                ctx.strokeRect(left, top, right - left, bottom - top);

                ctx.setLineDash([2, 3]);
                ctx.beginPath();
                ctx.moveTo(left, (top + bottom) / 2);
                ctx.lineTo(right, (top + bottom) / 2);
                ctx.stroke();

                ctx.globalAlpha = 1;
                if (!zone.retired) {
                  ctx.fillStyle = c;
                  ctx.fillText(
                    `${zone.kind.toUpperCase()} ${zone.bottom.toFixed(2)} – ${zone.top.toFixed(2)}`,
                    left + 7,
                    top + 12,
                  );
                }
              }
            }

            ctx.globalAlpha = 1;
            ctx.setLineDash([]);

            // 2. Diagonal Pivot Trendlines
            if (settings.trendlines && engine.diagLines?.length) {
              ctx.lineWidth = 1.5;
              ctx.setLineDash([]);
              ctx.globalAlpha = 0.9;
              for (const ray of engine.diagLines) {
                const x1 = xAt(ray.p1.time, ray.p1.index);
                const x2 = xAt(ray.p2.time, ray.p2.index);
                const y1 = y(ray.p1.price);
                const y2 = y(ray.p2.price);
                if (x1 === null || x2 === null || y1 === null || y2 === null || x2 - x1 < 1) continue;

                const slopePx = (y2 - y1) / (x2 - x1);
                const xStart = Math.max(0, x1);
                const yStart = x1 < 0 ? y1 + slopePx * (xStart - x1) : y1;
                const yEnd = y2 + slopePx * (edge - x2);

                ctx.strokeStyle = ray.color;
                ctx.beginPath();
                ctx.moveTo(xStart, yStart);
                ctx.lineTo(edge, yEnd);
                ctx.stroke();
              }
              ctx.globalAlpha = 1;
            }

            // 3. ATR Dot Bands & Thick TREND Line
            if (settings.trendlines) {
              ctx.fillStyle = palette.atrBand;
              for (const band of [engine.upper, engine.lower]) {
                for (let i = 0; i < band.length; i++) {
                  const p = band[i]!;
                  const px = xAt(p.time, i);
                  if (px === null || px < -4 || px > edge + 4) continue;
                  const py = y(p.value);
                  if (py === null) continue;
                  ctx.beginPath();
                  ctx.arc(px, py, 3, 0, Math.PI * 2);
                  ctx.fill();
                }
              }

              ctx.lineCap = "round";
              for (const pass of [0, 1]) {
                for (let i = 1; i < engine.mid.length; i++) {
                  const a = engine.mid[i - 1]!;
                  const b = engine.mid[i]!;
                  const x1 = xAt(a.time, i - 1);
                  const x2 = xAt(b.time, i);
                  if (x1 === null || x2 === null || x2 < 0 || x1 > edge) continue;
                  const y1 = y(a.value);
                  const y2 = y(b.value);
                  if (y1 === null || y2 === null) continue;

                  ctx.strokeStyle = pass ? (b.rising ? palette.trendUp : palette.trendDown) : palette.trendOutline;
                  ctx.lineWidth = pass ? 4 : 6;
                  ctx.beginPath();
                  ctx.moveTo(x1, y1);
                  ctx.lineTo(x2, y2);
                  ctx.stroke();
                }
              }
            }

            // 4. Auto Fibonacci
            if (settings.fibonacci && engine.fib.length && bars.length) {
              const lastIdx = bars.length - 1;
              const lastX = xAt(bars[lastIdx]!.time, lastIdx);
              if (lastX !== null) {
                const barSpacing = ts.options().barSpacing || 6;
                for (const rawFib of engine.fib) {
                  const fib = rawFib as ExtendedFib;
                  const rawLeft = xAt(fib.time, fib.startIndex);
                  const py = y(fib.price);
                  if (rawLeft === null || py === null) continue;
                  const left = Math.max(0, rawLeft);
                  const right = Math.min(edge - 8, lastX + barSpacing * 8);
                  if (right <= left) continue;

                  ctx.strokeStyle = palette.gold;
                  ctx.globalAlpha = 0.45;
                  ctx.lineWidth = 1;
                  ctx.setLineDash([4, 5]);
                  ctx.beginPath();
                  ctx.moveTo(left, py);
                  ctx.lineTo(right, py);
                  ctx.stroke();

                  ctx.globalAlpha = 0.85;
                  ctx.fillStyle = palette.gold;
                  ctx.fillText(`${fib.ratio.toFixed(3)}  ${fib.price.toFixed(2)}`, right + 7, py - 4);
                  ctx.globalAlpha = 1;
                }
              }
            }

            // 5. Labels
            ctx.setLineDash([]);
            if (settings.labels && engine.signals.length) {
              for (const signal of engine.signals) {
                const px = xTime(signal.time);
                if (px === null || px <= 2 || px >= edge - 2) continue;
                const py = y(signal.price);
                if (py === null || py < 12 || py > h - 34) continue;

                const c =
                  signal.color ??
                  (signal.kind === "up" ? palette.up : signal.kind === "down" ? palette.down : palette.gold);
                const tag = signal.pill ?? (signal.text.includes("▲") || signal.text.includes("▼"));
                const width = ctx.measureText(signal.text).width + 12;
                const above = signal.pos ? signal.pos === "above" : signal.text.includes("SELL");
                const left = Math.min(edge - width - 5, Math.max(5, px - width / 2));
                const top = py + (above ? -28 : 17);

                if (tag) {
                  ctx.fillStyle = palette.background;
                  ctx.fillRect(left, top - 11, width, 19);
                  ctx.strokeStyle = c;
                  ctx.globalAlpha = 0.6;
                  ctx.strokeRect(left, top - 11, width, 19);
                  ctx.globalAlpha = 1;
                }
                ctx.fillStyle = c;
                ctx.fillText(signal.text, left + 6, top + 1);
              }
            }

            ctx.restore();
          }
        } catch {
          // Keep render loop alive during resizes
        }
        frame = requestAnimationFrame(draw);
      };

      frame = requestAnimationFrame(draw);

      resize = new ResizeObserver(() => {
        if (!chart) return;
        const w = element.clientWidth;
        const h = element.clientHeight;
        if (w > 0 && h > 0) {
          chart.applyOptions({ width: w, height: h, timeScale: { rightOffset: w > 760 ? 62 : 8 } });
        }
      });
      resize.observe(element);
    } catch (err) {
      setChartError(err instanceof Error ? err.message : String(err));
    }

    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      resize?.disconnect();
      update.current = null;
      if (chartRef) chartRef.current = null;
      chart?.remove();
    };
  }, [chartRef]);

  return (
    <>
      <div
        className="chart-host"
        ref={host}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        aria-label="Interactive candlestick chart"
      />
      <canvas
        className="chart-canvas"
        ref={canvas}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
        aria-hidden="true"
      />
      {chartError && (
        <div
          style={{
            position: "absolute",
            top: 48,
            left: 16,
            zIndex: 50,
            background: "#2a0f14",
            color: "#ff6b7a",
            border: "1px solid #ff2e4c",
            padding: "8px 12px",
            fontFamily: "monospace",
            fontSize: 12,
          }}
        >
          Chart error: {chartError}
        </div>
      )}
    </>
  );
}
