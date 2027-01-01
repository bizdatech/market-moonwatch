import { useEffect, useRef } from "react";
import { createChart, ColorType, LineStyle, type UTCTimestamp, type IChartApi, type Logical } from "lightweight-charts";
import type { Bar } from "@/services/marketData";
import type { EngineOutput, Settings } from "@/engine/bizTrendEngine";
import { vwapSeries } from "@/engine/analysis";
import { anchoredRange, latestCandleRange } from "@/lib/chartViewport";
import { getMoomooLevels, subscribeMoomooLevels } from "@/lib/moomooLevels";
import { nearestIndicator, type IndicatorSegment } from "@/lib/indicatorHitTest";

export type ChartCommand = "in" | "out" | "fit" | "latest";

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
  chartRef: React.RefObject<IChartApi | null>;
  viewKey?: string;
}) {
  const latest = useRef({ bars, engine, settings, viewKey });
  const update = useRef<(() => void) | null>(null);
  useEffect(() => {
    latest.current = { bars, engine, settings, viewKey };
    update.current?.();
  }, [bars, engine, settings, viewKey]);

  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const priceTag = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = host.current;
    const overlay = canvas.current;
    const tag = priceTag.current;
    if (!element || !overlay || !tag) return;

    const css = getComputedStyle(document.documentElement);
    const color = (token: string) => css.getPropertyValue(token).trim();

    // lightweight-charts v4 parses legacy RGB/hex, so normalize semantic OKLCH tokens via canvas.
    const colorCanvas = document.createElement("canvas").getContext("2d");
    const colors = new Map<string, string>();
    const rgb = (token: string) => {
      const cached = colors.get(token);
      if (cached) return cached;
      if (!colorCanvas) return color(token);
      colorCanvas.clearRect(0, 0, 1, 1);
      colorCanvas.fillStyle = color(token);
      colorCanvas.fillRect(0, 0, 1, 1);
      const p = colorCanvas.getImageData(0, 0, 1, 1).data;
      const value = `rgba(${p[0]},${p[1]},${p[2]},${(p[3] ?? 255) / 255})`;
      colors.set(token, value);
      return value;
    };

    const up = rgb("--up");
    const down = rgb("--down");
    const gold = rgb("--gold");

    const chart = createChart(element, {
      width: element.clientWidth,
      height: element.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: rgb("--chart") },
        textColor: rgb("--muted-foreground"),
        fontSize: 10,
        fontFamily: "IBM Plex Mono",
      },
      grid: {
        vertLines: { color: rgb("--grid"), style: LineStyle.Dotted },
        horzLines: { color: rgb("--grid"), style: LineStyle.Dotted },
      },
      crosshair: {
        vertLine: { color: rgb("--muted-foreground"), labelBackgroundColor: rgb("--secondary") },
        horzLine: { color: rgb("--muted-foreground"), labelBackgroundColor: rgb("--secondary") },
      },
      rightPriceScale: {
        borderColor: rgb("--border"),
        scaleMargins: { top: 0.16, bottom: 0.23 },
      },
      timeScale: {
        borderColor: rgb("--border"),
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 60,
        barSpacing: 6,
        fixLeftEdge: false,
      },
    });

    chartRef.current = chart;

    const candles = chart.addCandlestickSeries({
      upColor: up,
      downColor: down,
      borderUpColor: up,
      borderDownColor: down,
      wickUpColor: up,
      wickDownColor: down,
      priceLineColor: up,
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
    const fast = chart.addLineSeries({ ...lineOptions, color: rgb("--ema-fast"), lineWidth: 1 });
    const slow = chart.addLineSeries({ ...lineOptions, color: rgb("--ema-slow"), lineWidth: 1 });
    const long = chart.addLineSeries({ ...lineOptions, color: rgb("--ema-long"), lineWidth: 2 });

    const vwapLine = chart.addLineSeries({ ...lineOptions, lastValueVisible: true, color: "#38bdf8", lineWidth: 2, lineStyle: LineStyle.Solid, title: "VWAP" });

    let currentKey: string | null = null;
    let firstTime: number | undefined;
    let timeIndex = new Map<number, number>();
    let indicatorLines: { name: string; color: string; points: Map<number, { value: number; newSession?: boolean; rising?: boolean }> }[] = [];
    let queueDraw = () => {};

    update.current = () => {
      tag.hidden = true;
      const { bars, engine, settings, viewKey } = latest.current;
      if (!bars.length || !engine) {
        indicatorLines = [];
        if (currentKey !== viewKey) {
          for (const series of [candles, volume, fast, slow, long, vwapLine]) series.setData([]);
          candles.setMarkers([]);
          currentKey = null;
          firstTime = undefined;
          queueDraw();
        }
        return;
      }

      timeIndex = new Map(bars.map((b, i) => [b.time, i]));
      const range = chart.timeScale().getVisibleLogicalRange();
      const shift = firstTime === undefined ? 0 : (timeIndex.get(firstTime) ?? 0);

      candles.setData(bars.map((b) => ({ ...b, time: b.time as UTCTimestamp })));
      volume.applyOptions({ visible: settings.volume });
      volume.setData(
        bars.map((b) => ({
          time: b.time as UTCTimestamp,
          value: b.volume,
          color: (b.close >= b.open ? up : down).replace(/,[^,]+\)$/, ",0.28)"),
        })),
      );

      for (const [series, points] of [
        [fast, engine.emas.fast],
        [slow, engine.emas.slow],
        [long, engine.emas.long],
      ] as const) {
        series.applyOptions({ visible: settings.ema });
        series.setData(points.map((b) => ({ ...b, time: b.time as UTCTimestamp })));
      }

      const intraday = bars[1] !== undefined && bars[0] !== undefined && bars[1].time - bars[0].time < 80_000;
      const vwapPoints = settings.vwap && intraday ? vwapSeries(bars) : [];
      indicatorLines = [];
      const addIndicator = (name: string, color: string, points: { time: number; value: number; newSession?: boolean }[]) => {
        indicatorLines.push({ name, color, points: new Map(points.map(p => [p.time, p])) });
      };
      if (settings.ema) {
        addIndicator(`EMA ${settings.emaFast}`, rgb('--ema-fast'), engine.emas.fast);
        addIndicator(`EMA ${settings.emaSlow}`, rgb('--ema-slow'), engine.emas.slow);
        addIndicator(`EMA ${settings.emaLong}`, rgb('--ema-long'), engine.emas.long);
      }
      if (vwapPoints.length) addIndicator('VWAP', '#38bdf8', vwapPoints);
      if (settings.trendlines) {
        addIndicator('TREND', gold, engine.mid);
        addIndicator('ATR Upper', rgb('--atr-band'), engine.upper);
        addIndicator('ATR Lower', rgb('--atr-band'), engine.lower);
      }
      vwapLine.applyOptions({ visible: settings.vwap && intraday });
      // The first point of each session is transparent so the line never joins one day's VWAP to the next.
      vwapLine.setData(
        settings.vwap && intraday
          ? vwapPoints.map((p) => ({ time: p.time as UTCTimestamp, value: p.value, ...(p.newSession ? { color: "rgba(56,189,248,0)" } : {}) }))
          : [],
      );

      candles.setMarkers(
        settings.labels
          ? engine.signals
              .filter((s) => s.text === "BUY ▲")
              .map((s) => ({
                time: s.time as UTCTimestamp,
                position: "belowBar" as const,
                color: up,
                shape: "arrowUp" as const,
              }))
          : [],
      );

      const reframe = currentKey !== viewKey;
      firstTime = bars[0]?.time;
      if (!reframe && range) chart.timeScale().setVisibleLogicalRange(anchoredRange(range, shift));
      else {
        chart.priceScale("right").applyOptions({ autoScale: true });
        chart.timeScale().resetTimeScale();
        chart.timeScale().setVisibleLogicalRange(latestCandleRange(bars.length));
      }
      currentKey = viewKey;
      queueDraw();
    };

    update.current();

    const ctx = overlay.getContext("2d");
    let frame = 0;
    let inView = true;
    let dragging = false;
    let lastDraw = 0;

    const draw = () => {
      const { bars, engine, settings, viewKey } = latest.current;
      if (!ctx) return;

      const w = element.clientWidth;
      const h = element.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (overlay.width !== w * dpr || overlay.height !== h * dpr) {
        overlay.width = w * dpr;
        overlay.height = h * dpr;
        overlay.style.width = `${w}px`;
        overlay.style.height = `${h}px`;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (!engine) return;

      const edge = w - chart.priceScale("right").width();
      const range = chart.timeScale().getVisibleLogicalRange();
      const start = Math.max(0, Math.floor(range?.from ?? 0) - 1);
      const end = Math.min(bars.length - 1, Math.ceil(range?.to ?? bars.length) + 1);
      const visibleTime = (time: number) => {
        const index = timeIndex.get(time);
        return index !== undefined && index >= start && index <= end;
      };
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, edge, h - 28);
      ctx.clip();

      const x = (time: number) => chart.timeScale().timeToCoordinate(time as UTCTimestamp);
      const xAt = (time: number) => {
        const px = x(time);
        if (px !== null) return px;
        const idx = timeIndex.get(time);
        return idx !== undefined ? chart.timeScale().logicalToCoordinate(idx as Logical) : null;
      };
      const y = (price: number) => candles.priceToCoordinate(price);

      ctx.font = '9px "IBM Plex Mono"';
      // When zoomed far out, drop text labels (zones, Fib, signal pills) so the chart stays readable.
      const crowded = chart.timeScale().options().barSpacing < 3.5;

      // 1. Biz S/R Zones (stays visible even when zone origin is scrolled off the left edge)
      if (settings.zones) {
        for (const zone of engine.zones) {
          const rawLeft = xAt(zone.start);
          const top = y(zone.top);
          const bottom = y(zone.bottom);
          const rawRight = zone.retired ? xAt(zone.retired) : edge;
          if (rawLeft === null || top === null || bottom === null || rawRight === null) continue;

          const left = Math.max(0, rawLeft);
          const right = Math.min(edge, rawRight);
          if (right <= left) continue;

          const c =
            zone.kind === "support"
              ? rgb("--zone-support")
              : zone.kind === "resistance"
                ? rgb("--zone-resistance")
                : rgb("--retired");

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
          if (!zone.retired && !crowded) {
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

      // 2. Diagonal Pivot Trendlines (crimson resistance ray + olive/gold support ray)
      if (settings.trendlines && engine.diagLines?.length) {
        ctx.lineWidth = 1.5;
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.9;
        for (const ray of engine.diagLines) {
          const x1 = xAt(ray.p1.time);
          const x2 = xAt(ray.p2.time);
          const y1 = y(ray.p1.price);
          const y2 = y(ray.p2.price);
          if (x1 === null || x2 === null || y1 === null || y2 === null || x2 <= x1) continue;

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

      // 3. ATR Dot Bands & Thick TREND Centre Line
      if (settings.trendlines) {
        ctx.fillStyle = rgb("--atr-band");
        for (const band of [engine.upper, engine.lower]) {
          for (const p of band) {
            if (!visibleTime(p.time)) continue;
            const px = x(p.time);
            const py = y(p.value);
            if (px === null || py === null) continue;
            ctx.beginPath();
            ctx.arc(px, py, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.lineCap = "round";
        for (const pass of [0, 1]) {
          for (let i = Math.max(1, start); i <= end; i++) {
            const a = engine.mid[i - 1];
            const b = engine.mid[i];
            if (!a || !b) continue;
            const x1 = xAt(a.time);
            const x2 = xAt(b.time);
            const y1 = y(a.value);
            const y2 = y(b.value);
            if (x1 === null || x2 === null || y1 === null || y2 === null) continue;
            if (x2 < 0 || x1 > edge) continue;

            ctx.strokeStyle = pass ? (b.rising ? rgb("--trend-up") : rgb("--trend-down")) : rgb("--trend-outline");
            ctx.lineWidth = pass ? 4 : 6;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }
        }
      }

      // 4. Auto Fibonacci Retracements (stays visible even when swing anchor is off-screen left)
      if (settings.fibonacci) {
        const last = bars.at(-1);
        const lastX = last ? xAt(last.time) : null;
        if (lastX !== null) {
          for (const fib of engine.fib) {
            const rawLeft = xAt(fib.time);
            const py = y(fib.price);
            if (rawLeft === null || py === null) continue;
            const left = Math.max(0, rawLeft);
            const right = Math.min(edge - 8, lastX + chart.timeScale().options().barSpacing * 8);
            if (right <= left) continue;

            ctx.strokeStyle = gold;
            ctx.globalAlpha = 0.45;
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 5]);
            ctx.beginPath();
            ctx.moveTo(left, py);
            ctx.lineTo(right, py);
            ctx.stroke();

            ctx.globalAlpha = 0.85;
            ctx.fillStyle = gold;
            if (!crowded) ctx.fillText(`${fib.ratio.toFixed(3)}  ${fib.price.toFixed(2)}`, right + 7, py - 4);
            ctx.globalAlpha = 1;
          }
        }
      }

      // 5. Reversal, Institutional Volume, Breakout & Retest Labels (strict bounds prevent edge pile-up)
      ctx.setLineDash([]);
      if (settings.labels) {
        for (const signal of engine.signals) {
          if (!visibleTime(signal.time)) continue;
          const px = x(signal.time);
          const py = y(signal.price);
          if (px === null || px <= 2 || px >= edge - 2 || py === null || py < 12 || py > h - 34) continue;

          const c = signal.color ?? (signal.kind === "up" ? up : signal.kind === "down" ? down : gold);
          if (crowded) {
            ctx.fillStyle = c;
            ctx.beginPath();
            ctx.arc(px, py, 2.5, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          const tag = signal.pill ?? (signal.text.includes("▲") || signal.text.includes("▼"));
          const width = ctx.measureText(signal.text).width + 12;
          const above = signal.pos ? signal.pos === "above" : signal.text.includes("SELL");
          const left = Math.min(edge - width - 5, Math.max(5, px - width / 2));
          const top = py + (above ? -28 : 17);

          if (tag) {
            ctx.fillStyle = rgb("--background");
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

      // 6. Moomoo option levels: thin dashed lines, label only at the right edge.
      const levels = getMoomooLevels(viewKey.split(":")[1] ?? "");
      if (levels) {
        const rows: [string, number | null, string][] = [
          ["PUT", levels.putFloor, up],
          ["CALL", levels.callWall, down],
          ["PAIN", levels.maxPain, "#c084fc"],
        ];
        ctx.lineWidth = 1;
        for (const [name, price, lineColor] of rows) {
          if (price === null) continue;
          const py = y(price);
          if (py === null || py < 0 || py > h - 28) continue;
          ctx.strokeStyle = lineColor;
          ctx.globalAlpha = 0.7;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(0, py);
          ctx.lineTo(edge, py);
          ctx.stroke();
          ctx.setLineDash([]);
          const label = `${name} ${price.toFixed(2)}`;
          const width = ctx.measureText(label).width + 8;
          ctx.globalAlpha = 0.9;
          ctx.fillStyle = rgb("--background");
          ctx.fillRect(edge - width - 2, py - 7, width, 13);
          ctx.fillStyle = lineColor;
          ctx.fillText(label, edge - width + 2, py + 3);
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    };

    // Idle charts do no overlay work. Coalesce interaction/data/resize draws to 30 fps.
    queueDraw = () => {
      if (frame || !inView || document.visibilityState === 'hidden') return;
      const render = (now: number) => {
        if (now - lastDraw < 1000 / 30) { frame = requestAnimationFrame(render); return; }
        frame = 0;
        if (!inView || document.visibilityState === 'hidden') return;
        lastDraw = now; draw();
      };
      frame = requestAnimationFrame(render);
    };
    // Read the actual pointer height, not the magnet-snapped candle price.
    // Direct DOM updates avoid rerendering the workspace on every movement.
    let touchPointer: number | null = null;
    const hidePrice = () => { tag.hidden = true; };
    const showPrice = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const width = element.clientWidth - chart.priceScale('right').width();
      const height = element.clientHeight - chart.timeScale().height();
      if (!latest.current.bars.length || x < 0 || x >= width || y < 0 || y >= height) {
        hidePrice();
        return;
      }
      const logical = chart.timeScale().coordinateToLogical(x);
      const segments: IndicatorSegment[] = [];
      if (logical !== null) {
        const i = Math.floor(logical);
        const a = latest.current.bars[i];
        const b = latest.current.bars[i + 1];
        if (a && b) {
          const ax = chart.timeScale().timeToCoordinate(a.time as UTCTimestamp);
          const bx = chart.timeScale().timeToCoordinate(b.time as UTCTimestamp);
          if (ax !== null && bx !== null) for (const line of indicatorLines) {
            const av = line.points.get(a.time);
            const bv = line.points.get(b.time);
            // Do not recognize the invisible VWAP bridge between sessions.
            if (!av || !bv || bv.newSession) continue;
            const ay = candles.priceToCoordinate(av.value);
            const by = candles.priceToCoordinate(bv.value);
            const lineColor = line.name === 'TREND' ? rgb(bv.rising ? '--trend-up' : '--trend-down') : line.color;
            if (ay !== null && by !== null) segments.push({ name: line.name, color: lineColor, a: { x: ax, y: ay }, b: { x: bx, y: by } });
          }
        }
      }
      const hit = nearestIndicator(segments, x, y);
      const price = candles.coordinateToPrice(hit?.y ?? y);
      if (price === null || !Number.isFinite(price)) { hidePrice(); return; }
      const digits = Math.abs(price) < 1 ? 6 : Math.abs(price) < 10 ? 4 : 2;
      tag.textContent = `${hit ? `${hit.name} · ` : ''}$${price.toFixed(digits)}`;
      tag.style.borderColor = hit?.color ?? '';
      tag.style.color = hit?.color ?? '';
      tag.hidden = false;
      const touch = event.pointerType === 'touch';
      const left = touch ? x - tag.offsetWidth / 2 : x + 14;
      const top = touch ? y - tag.offsetHeight - 30 : y - tag.offsetHeight / 2;
      tag.style.left = `${Math.max(4, Math.min(width - tag.offsetWidth - 4, left))}px`;
      tag.style.top = `${Math.max(4, Math.min(height - tag.offsetHeight - 4, top))}px`;
    };
    const downEvent = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        if (touchPointer !== null) { hidePrice(); return; }
        touchPointer = event.pointerId;
      }
      dragging = true; showPrice(event); queueDraw();
    };
    const moveEvent = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || event.pointerId === touchPointer) showPrice(event);
      if (dragging) queueDraw();
    };
    const upEvent = (event: PointerEvent) => {
      if (event.pointerType === 'touch') { touchPointer = null; hidePrice(); }
      dragging = false; queueDraw();
    };
    const visibilityEvent = () => queueDraw();
    chart.timeScale().subscribeVisibleLogicalRangeChange(queueDraw);
    const unsubscribeLevels = subscribeMoomooLevels(() => queueDraw());
    element.addEventListener('pointerdown', downEvent);
    element.addEventListener('pointermove', moveEvent, { passive: true });
    element.addEventListener('pointerleave', hidePrice);
    window.addEventListener('pointerup', upEvent);
    window.addEventListener('pointercancel', upEvent);
    element.addEventListener('wheel', queueDraw, { passive: true });
    document.addEventListener('visibilitychange', visibilityEvent);
    const intersection = new IntersectionObserver(entries => { inView = entries[0]?.isIntersecting ?? false; if (inView) queueDraw(); });
    intersection.observe(element);
    queueDraw();
    const resize = new ResizeObserver(() => {
      chart.applyOptions({ width: element.clientWidth, height: element.clientHeight });
      queueDraw();
    });
    resize.observe(element);

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      unsubscribeLevels();
      intersection.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(queueDraw);
      element.removeEventListener('pointerdown', downEvent);
      element.removeEventListener('pointermove', moveEvent);
      element.removeEventListener('pointerleave', hidePrice);
      window.removeEventListener('pointerup', upEvent);
      window.removeEventListener('pointercancel', upEvent);
      element.removeEventListener('wheel', queueDraw);
      document.removeEventListener('visibilitychange', visibilityEvent);
      update.current = null;
      chartRef.current = null;
      chart.remove();
    };
  }, [chartRef]);

  return (
    <>
      <div className="chart-host" ref={host} aria-label="Interactive candlestick chart" />
      <canvas className="chart-canvas" ref={canvas} aria-hidden="true" />
      <div className="chart-price-tag" ref={priceTag} hidden aria-hidden="true" />
    </>
  );
}
