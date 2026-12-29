import * as Haptics from "expo-haptics";
import { useCallback, useMemo, useRef, useState } from "react";
import { Platform, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";

import { Text } from "@/components/ui/Text";
import type { GetCandlesOutput } from "@/lib/api.gen";
import { formatBarTime, formatPrice } from "@/lib/format";
import { useSignalColors, useThemeColors } from "@/lib/theme";

interface CandleChartProps {
  data: GetCandlesOutput;
  height?: number;
}

const VISIBLE_BARS = 72;
const PAD_TOP = 18;
const PAD_BOTTOM = 22;
const PAD_LEFT = 6;
const PAD_RIGHT = 58;

export function CandleChart({ data, height = 276 }: CandleChartProps) {
  const colors = useThemeColors();
  const sig = useSignalColors();
  const [width, setWidth] = useState(0);
  const [scrubIdx, setScrubIdx] = useState<number | null>(null);
  const lastHapticIdx = useRef<number | null>(null);

  const bars = useMemo(() => data.bars.slice(-VISIBLE_BARS), [data.bars]);
  const firstTime = bars[0]?.time ?? 0;

  const timeToIndex = useMemo(() => new Map(bars.map((b, i) => [b.time, i])), [bars]);
  const midMap = useMemo(() => new Map(data.mid.map((p) => [p.time, p])), [data.mid]);
  const vwapMap = useMemo(() => new Map(data.vwap.map((p) => [p.time, p.value])), [data.vwap]);

  const { minPrice, maxPrice, signals } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const b of bars) {
      if (b.low < lo) lo = b.low;
      if (b.high > hi) hi = b.high;
    }
    for (const p of data.upper) {
      if (p.time >= firstTime && p.value > hi) hi = p.value;
    }
    for (const p of data.lower) {
      if (p.time >= firstTime && p.value < lo) lo = p.value;
    }
    const pad = (hi - lo || 1) * 0.08;
    const visibleSignals = data.signals.filter((s) => timeToIndex.has(s.time));
    return { minPrice: lo - pad, maxPrice: hi + pad, signals: visibleSignals };
  }, [bars, data.upper, data.lower, data.signals, firstTime, timeToIndex]);

  const plotW = Math.max(1, width - PAD_LEFT - PAD_RIGHT);
  const plotH = Math.max(1, height - PAD_TOP - PAD_BOTTOM);
  const step = bars.length > 1 ? plotW / bars.length : plotW;
  const candleW = Math.max(2, Math.min(8, step * 0.65));

  const xOf = useCallback((idx: number) => PAD_LEFT + (idx + 0.5) * step, [step]);
  const yOf = useCallback(
    (price: number) => {
      const span = maxPrice - minPrice || 1;
      return PAD_TOP + ((maxPrice - price) / span) * plotH;
    },
    [maxPrice, minPrice, plotH],
  );

  const updateScrub = useCallback(
    (e: GestureResponderEvent) => {
      if (!bars.length || width <= 0) return;
      const lx = e.nativeEvent.locationX;
      const idx = Math.max(0, Math.min(bars.length - 1, Math.floor((lx - PAD_LEFT) / step)));
      setScrubIdx(idx);
      if (Platform.OS !== "web" && lastHapticIdx.current !== idx) {
        lastHapticIdx.current = idx;
        Haptics.selectionAsync().catch(() => {});
      }
    },
    [bars.length, step, width],
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.width);
    if (next > 0 && next !== width) setWidth(next);
  };

  const linePoints = (pts: { time: number; value: number }[]) =>
    pts
      .filter((p) => timeToIndex.has(p.time))
      .map((p) => `${xOf(timeToIndex.get(p.time)!).toFixed(1)},${yOf(p.value).toFixed(1)}`)
      .join(" ");

  const upperPts = useMemo(() => (width > 0 ? linePoints(data.upper) : ""), [data.upper, width, xOf, yOf, timeToIndex]);
  const lowerPts = useMemo(() => (width > 0 ? linePoints(data.lower) : ""), [data.lower, width, xOf, yOf, timeToIndex]);
  const vwapPts = useMemo(() => (width > 0 ? linePoints(data.vwap) : ""), [data.vwap, width, xOf, yOf, timeToIndex]);

  const midSegments = useMemo(() => {
    if (width <= 0) return [];
    const vis = data.mid.filter((p) => timeToIndex.has(p.time));
    const segs: { x1: number; y1: number; x2: number; y2: number; rising: boolean }[] = [];
    for (let i = 1; i < vis.length; i++) {
      const a = vis[i - 1];
      const b = vis[i];
      if (!a || !b) continue;
      segs.push({
        x1: xOf(timeToIndex.get(a.time)!),
        y1: yOf(a.value),
        x2: xOf(timeToIndex.get(b.time)!),
        y2: yOf(b.value),
        rising: b.rising,
      });
    }
    return segs;
  }, [data.mid, width, xOf, yOf, timeToIndex]);

  const gridPrices = useMemo(() => {
    const span = maxPrice - minPrice || 1;
    return [0.12, 0.5, 0.88].map((r) => maxPrice - span * r);
  }, [maxPrice, minPrice]);

  const activeBar = scrubIdx !== null ? bars[scrubIdx] : undefined;
  const activeMid = activeBar ? midMap.get(activeBar.time) : undefined;
  const activeVwap = activeBar ? vwapMap.get(activeBar.time) : undefined;

  return (
    <View className="w-full">
      <View className="min-h-[24px] flex-row items-center justify-between px-1 pb-1">
        {activeBar ? (
          <View className="flex-1 flex-row flex-wrap items-center gap-x-3 gap-y-0.5">
            <Text className="text-[12px] font-semibold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
              {formatBarTime(activeBar.time, data.tf)}
            </Text>
            <Text className="text-[12px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
              O {formatPrice(activeBar.open)} · H {formatPrice(activeBar.high)} · L {formatPrice(activeBar.low)} · C{" "}
              {formatPrice(activeBar.close)}
            </Text>
          </View>
        ) : (
          <View className="flex-1 flex-row items-center gap-3">
            <LegendDot color={sig.bull} label="Trend" />
            <LegendDot color={sig.band} label="ATR" />
            {data.vwapLast !== null && <LegendDot color={sig.vwap} label={`VWAP ${formatPrice(data.vwapLast)}`} />}
          </View>
        )}
      </View>

      <View
        onLayout={onLayout}
        style={{ height }}
        className="w-full overflow-hidden rounded-control bg-card"
        accessible
        accessibilityLabel={`${data.symbol} ${data.tf} candlestick chart, last price ${formatPrice(data.price)}. Drag to inspect candles.`}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={updateScrub}
        onResponderMove={updateScrub}
        onResponderRelease={() => {
          setScrubIdx(null);
          lastHapticIdx.current = null;
        }}
        onResponderTerminate={() => {
          setScrubIdx(null);
          lastHapticIdx.current = null;
        }}
      >
        {width > 0 && bars.length > 0 && (
          <Svg width={width} height={height}>
            {gridPrices.map((gp, i) => {
              const gy = yOf(gp);
              return (
                <G key={i}>
                  <Line x1={PAD_LEFT} y1={gy} x2={width - PAD_RIGHT} y2={gy} stroke={sig.grid} strokeWidth={1} />
                  <SvgText
                    x={width - PAD_RIGHT + 6}
                    y={gy + 4}
                    fontSize={10}
                    fill={colors.mutedForeground}
                    fontWeight="500"
                  >
                    {gp >= 1000 ? gp.toFixed(0) : gp >= 1 ? gp.toFixed(2) : gp.toFixed(4)}
                  </SvgText>
                </G>
              );
            })}

            {upperPts.length > 0 && (
              <Polyline points={upperPts} fill="none" stroke={sig.band} strokeWidth={1} strokeDasharray="3,4" opacity={0.75} />
            )}
            {lowerPts.length > 0 && (
              <Polyline points={lowerPts} fill="none" stroke={sig.band} strokeWidth={1} strokeDasharray="3,4" opacity={0.75} />
            )}
            {vwapPts.length > 0 && (
              <Polyline points={vwapPts} fill="none" stroke={sig.vwap} strokeWidth={1.5} opacity={0.9} />
            )}

            {midSegments.map((seg, i) => (
              <Line
                key={i}
                x1={seg.x1}
                y1={seg.y1}
                x2={seg.x2}
                y2={seg.y2}
                stroke={seg.rising ? sig.bull : sig.bear}
                strokeWidth={2}
              />
            ))}

            {bars.map((b, i) => {
              const cx = xOf(i);
              const isUp = b.close >= b.open;
              const c = isUp ? sig.bull : sig.bear;
              const top = yOf(Math.max(b.open, b.close));
              const bot = yOf(Math.min(b.open, b.close));
              const bodyH = Math.max(1.5, bot - top);
              return (
                <G key={b.time}>
                  <Line x1={cx} y1={yOf(b.high)} x2={cx} y2={yOf(b.low)} stroke={c} strokeWidth={1.1} />
                  <Rect x={cx - candleW / 2} y={top} width={candleW} height={bodyH} fill={c} rx={1} />
                </G>
              );
            })}

            {signals.map((s, idx) => {
              const barIdx = timeToIndex.get(s.time);
              if (barIdx === undefined) return null;
              const cx = xOf(barIdx);
              const isAbove = s.pos === "above";
              const cy = yOf(s.price) + (isAbove ? -10 : 12);
              const fill = s.kind === "up" ? sig.bull : s.kind === "down" ? sig.bear : sig.gold;
              const short = s.text.includes("★") ? "★DIV" : s.text.startsWith("BOTTOM") ? "BTM" : s.text.startsWith("TOP") ? "TOP" : "";
              return (
                <G key={`${s.time}-${idx}`}>
                  <Circle cx={cx} cy={cy} r={short.length > 0 ? 3.5 : 2.2} fill={fill} opacity={short.length > 0 ? 1 : 0.75} />
                  {short.length > 0 && (
                    <SvgText
                      x={Math.max(PAD_LEFT + 14, Math.min(width - PAD_RIGHT - 16, cx))}
                      y={isAbove ? Math.max(12, cy - 6) : Math.min(height - 6, cy + 12)}
                      fontSize={9}
                      fontWeight="700"
                      fill={fill}
                      textAnchor="middle"
                    >
                      {short}
                    </SvgText>
                  )}
                </G>
              );
            })}

            {activeBar && scrubIdx !== null && (
              <G>
                <Line
                  x1={xOf(scrubIdx)}
                  y1={PAD_TOP}
                  x2={xOf(scrubIdx)}
                  y2={height - PAD_BOTTOM}
                  stroke={colors.foreground}
                  strokeWidth={1}
                  strokeDasharray="2,2"
                  opacity={0.55}
                />
                <Circle cx={xOf(scrubIdx)} cy={yOf(activeBar.close)} r={4} fill={colors.primary} />
              </G>
            )}
          </Svg>
        )}
      </View>

      {activeBar && (activeMid || activeVwap !== undefined) && (
        <View className="mt-1 flex-row items-center gap-4 px-1">
          {activeMid && (
            <Text className="text-[11px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
              Trend {formatPrice(activeMid.value)}
            </Text>
          )}
          {activeVwap !== undefined && (
            <Text className="text-[11px]" style={{ color: sig.vwap, fontVariant: ["tabular-nums"] }}>
              VWAP {formatPrice(activeVwap)}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
      <Text className="text-[11px] text-muted-foreground">{label}</Text>
    </View>
  );
}