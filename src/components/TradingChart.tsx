import { useEffect, useRef } from 'react';
import { createChart, ColorType, LineStyle, type UTCTimestamp, type IChartApi } from 'lightweight-charts';
import type { Bar } from '@/services/marketData';
import type { EngineOutput, Settings } from '@/engine/bizTrendEngine';
export type ChartCommand = 'in' | 'out' | 'fit' | 'latest';
export function TradingChart({ bars, engine, settings, chartRef, viewKey = '' }: { bars: Bar[]; engine: EngineOutput | null; settings: Settings; chartRef: React.RefObject<IChartApi | null>; viewKey?: string }) {
  // Remember zoom/pan per symbol+timeframe so live ticks and refreshes never reset the view.
  const saved = useRef<{ key: string; range: { from: number; to: number } | null }>({ key: '', range: null });
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = host.current; const overlay = canvas.current;
    if (!element || !overlay || !bars.length || !engine) return;
    const css = getComputedStyle(document.documentElement);
    const color = (token: string) => css.getPropertyValue(token).trim();
    // lightweight-charts v4 parses legacy RGB/hex, so normalize semantic OKLCH tokens via canvas.
    const colorCanvas = document.createElement('canvas').getContext('2d');
    const rgb = (token: string) => { if (!colorCanvas) return color(token); colorCanvas.clearRect(0, 0, 1, 1); colorCanvas.fillStyle = color(token); colorCanvas.fillRect(0, 0, 1, 1); const p = colorCanvas.getImageData(0, 0, 1, 1).data; return `rgba(${p[0]},${p[1]},${p[2]},${(p[3] ?? 255) / 255})`; };
    const up = rgb('--up'); const down = rgb('--down'); const gold = rgb('--gold');
    const chart = createChart(element, {
      width: element.clientWidth, height: element.clientHeight,
      layout: { background: { type: ColorType.Solid, color: rgb('--chart') }, textColor: rgb('--muted-foreground'), fontSize: 10, fontFamily: 'IBM Plex Mono' },
      grid: { vertLines: { color: rgb('--grid'), style: LineStyle.Dotted }, horzLines: { color: rgb('--grid'), style: LineStyle.Dotted } },
      crosshair: { vertLine: { color: rgb('--muted-foreground'), labelBackgroundColor: rgb('--secondary') }, horzLine: { color: rgb('--muted-foreground'), labelBackgroundColor: rgb('--secondary') } },
      rightPriceScale: { borderColor: rgb('--border'), scaleMargins: { top: .16, bottom: .23 } },
      timeScale: { borderColor: rgb('--border'), timeVisible: true, secondsVisible: false, rightOffset: element.clientWidth > 760 ? 62 : 8, barSpacing: 6, fixLeftEdge: false },
    });
    chartRef.current = chart;
    const candles = chart.addCandlestickSeries({ upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down, priceLineColor: up, priceLineStyle: LineStyle.Dashed });
    candles.setData(bars.map(b => ({ ...b, time: b.time as UTCTimestamp })));
    if (settings.volume) {
      const volume = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'volume', lastValueVisible: false, priceLineVisible: false });
      volume.priceScale().applyOptions({ scaleMargins: { top: .82, bottom: 0 } });
      volume.setData(bars.map(b => ({ time: b.time as UTCTimestamp, value: b.volume, color: b.close >= b.open ? up.replace(/,[^,]+\)$/, ',0.28)') : down.replace(/,[^,]+\)$/, ',0.28)') })));
    }
    if (settings.ema) {
      const fast = chart.addLineSeries({ color: '#c8e624', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      const slow = chart.addLineSeries({ color: '#888888', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      fast.setData(engine.emas.fast.map(b => ({ ...b, time: b.time as UTCTimestamp })));
      const long = chart.addLineSeries({ color: '#555555', lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      long.setData(engine.emas.long.map(b => ({ ...b, time: b.time as UTCTimestamp })));
      slow.setData(engine.emas.slow.map(b => ({ ...b, time: b.time as UTCTimestamp })));
    }
    if (saved.current.key === viewKey && saved.current.range) chart.timeScale().setVisibleLogicalRange(saved.current.range);
    saved.current.key = viewKey;
    chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r) saved.current.range = { from: r.from, to: r.to }; });
    if (settings.labels) candles.setMarkers(engine.signals.filter(s => s.text === 'BUY ▲').map(s => ({ time: s.time as UTCTimestamp, position: 'belowBar' as const, color: up, shape: 'arrowUp' as const })));
    const ctx = overlay.getContext('2d');
    let frame = 0;
    const draw = () => {
      if (!ctx) return;
      const w = element.clientWidth; const h = element.clientHeight; const dpr = window.devicePixelRatio || 1;
      if (overlay.width !== w * dpr || overlay.height !== h * dpr) { overlay.width = w * dpr; overlay.height = h * dpr; overlay.style.width = `${w}px`; overlay.style.height = `${h}px`; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      const edge = w - chart.priceScale('right').width();
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, edge, h - 28); ctx.clip();
      const x = (time: number) => chart.timeScale().timeToCoordinate(time as UTCTimestamp);
      const y = (price: number) => candles.priceToCoordinate(price);
      ctx.font = '9px "IBM Plex Mono"';
      if (settings.zones) for (const zone of engine.zones) {
        const left = x(zone.start); const top = y(zone.top); const bottom = y(zone.bottom); const right = zone.retired ? x(zone.retired) : edge;
        if (left === null || top === null || bottom === null || right === null) continue;
        const c = zone.kind === 'support' ? '#c8e624' : zone.kind === 'resistance' ? '#ff1744' : '#888888';
        ctx.fillStyle = c; ctx.globalAlpha = zone.retired ? .07 : .13; ctx.fillRect(left, top, right - left, bottom - top);
        ctx.globalAlpha = zone.retired ? .2 : .55; ctx.strokeStyle = c; ctx.lineWidth = 1; ctx.setLineDash([]); ctx.strokeRect(left, top, right - left, bottom - top);
        ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(left, (top + bottom) / 2); ctx.lineTo(right, (top + bottom) / 2); ctx.stroke(); ctx.globalAlpha = 1;
        if (!zone.retired) { ctx.fillStyle = c; ctx.fillText(`${zone.kind.toUpperCase()} ${zone.bottom.toFixed(2)} – ${zone.top.toFixed(2)}`, left + 7, top + 12); }
      }
      ctx.globalAlpha = 1; ctx.setLineDash([]);
      if (settings.trendlines) {
        ctx.fillStyle = '#b05cff';
        for (const band of [engine.upper, engine.lower]) for (const p of band) { const px = x(p.time); const py = y(p.value); if (px === null || py === null) continue; ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill(); }
        ctx.lineCap = 'round';
        for (const pass of [0, 1]) for (let i = 1; i < engine.mid.length; i++) { const a = engine.mid[i - 1]!; const b = engine.mid[i]!; const x1 = x(a.time), x2 = x(b.time), y1 = y(a.value), y2 = y(b.value); if (x1 === null || x2 === null || y1 === null || y2 === null) continue; ctx.strokeStyle = pass ? (b.rising ? '#ff2e4c' : '#00c853') : 'rgba(0,0,0,0.7)'; ctx.lineWidth = pass ? 4 : 6; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
      }
      if (settings.fibonacci) for (const fib of engine.fib) {
        const left = x(fib.time); const py = y(fib.price);
        const last = bars.at(-1); const lastX = last ? x(last.time) : null;
        if (left === null || py === null || lastX === null) continue;
        const right = Math.min(edge - 8, lastX + chart.timeScale().options().barSpacing * 8);
        ctx.strokeStyle = gold; ctx.globalAlpha = .45; ctx.lineWidth = 1; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke(); ctx.globalAlpha = .85; ctx.fillStyle = gold; ctx.fillText(`${fib.ratio.toFixed(3)}  ${fib.price.toFixed(2)}`, right + 7, py - 4); ctx.globalAlpha = 1;
      }
      ctx.setLineDash([]);
      if (settings.labels) for (const signal of engine.signals) {
        const px = x(signal.time); const py = y(signal.price);
        if (px === null || py === null) continue;
        const c = signal.color ?? (signal.kind === 'up' ? up : signal.kind === 'down' ? down : gold);
        const tag = signal.pill ?? (signal.text.includes('▲') || signal.text.includes('▼')); const width = ctx.measureText(signal.text).width + 12;
        const above = signal.pos ? signal.pos === 'above' : signal.text.includes('SELL');
        const left = Math.min(edge - width - 5, Math.max(5, px - width / 2)); const top = py + (above ? -28 : 17);
        if (tag) { ctx.fillStyle = rgb('--background'); ctx.fillRect(left, top - 11, width, 19); ctx.strokeStyle = c; ctx.globalAlpha = .6; ctx.strokeRect(left, top - 11, width, 19); ctx.globalAlpha = 1; }
        ctx.fillStyle = c; ctx.fillText(signal.text, left + 6, top + 1);
      }
      ctx.restore(); frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    const resize = new ResizeObserver(() => chart.applyOptions({ width: element.clientWidth, height: element.clientHeight })); resize.observe(element);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); chartRef.current = null; chart.remove(); };
  }, [bars, engine, settings, chartRef, viewKey]);
  return <><div className="chart-host" ref={host} aria-label="Interactive candlestick chart" /><canvas className="chart-canvas" ref={canvas} aria-hidden="true" /></>;
}
