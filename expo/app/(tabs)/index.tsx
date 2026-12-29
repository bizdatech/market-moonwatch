import * as Haptics from "expo-haptics";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import { Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CandleChart } from "@/components/CandleChart";
import { useTabBarClearance } from "@/components/floating-tab-bar";
import { SegmentedControl } from "@/components/native";
import { DisplayText } from "@/components/ui/DisplayText";
import { GlassButton } from "@/components/ui/GlassButton";
import { Text } from "@/components/ui/Text";
import { getCandles, UNKNOWN_ENUM_VALUE, type GetCandlesOutput } from "@/lib/api.gen";
import { formatPct, formatPrice } from "@/lib/format";
import { readable } from "@/lib/layout";
import { BackendUnavailableError, isBackendAvailable } from "@/lib/lovable-api";
import { useMarket, type ConfirmBars, type MarketMode, type Timeframe } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { useSignalColors, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const TIMEFRAMES: { label: string; value: Timeframe }[] = [
  { label: "15m", value: "15m" },
  { label: "1H", value: "1h" },
  { label: "4H", value: "4h" },
  { label: "1D", value: "1d" },
];

const CONFIRM_BARS: ConfirmBars[] = [5, 4, 3, 2];

export default function ChartScreen() {
  const insets = useSafeAreaInsets();
  const tabClearance = useTabBarClearance();
  const colors = useThemeColors();
  const sig = useSignalColors();
  const { mode, symbol, tf, pivLen, favorites, setMode, selectSymbol, setTf, setPivLen } = useMarket();

  const [data, setData] = useState<GetCandlesOutput | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!isBackendAvailable()) {
        setLoading(false);
        setRefreshing(false);
        setError("Market feed is unavailable in this session.");
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await getCandles({ symbol, mode, tf, pivLen });
        setData(res);
      } catch (err) {
        if (err instanceof BackendUnavailableError) {
          setError("Market feed is unavailable in this session.");
        } else {
          setError(`Could not load candles for ${symbol}.`);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [symbol, mode, tf, pivLen],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const tick = () => {
    if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
  };

  const topPad = Platform.OS === "ios" ? 12 : insets.top + 12;
  const bottomPad = Platform.OS === "web" ? tabClearance + 24 : Platform.OS === "android" ? 28 : 20;

  const isUp = (data?.change ?? 0) >= 0;
  const trendLabel =
    data?.trend === "UPTREND"
      ? "UPTREND"
      : data?.trend === "DOWNTREND"
        ? "DOWNTREND"
        : data?.trend === UNKNOWN_ENUM_VALUE
          ? "OTHER"
          : "—";
  const trendColor = data?.trend === "UPTREND" ? sig.bull : data?.trend === "DOWNTREND" ? sig.bear : colors.mutedForeground;
  const trendBg = data?.trend === "UPTREND" ? sig.bullSoft : data?.trend === "DOWNTREND" ? sig.bearSoft : colors.muted;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={[readable, { paddingTop: topPad, paddingBottom: bottomPad, paddingHorizontal: 16 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
    >
      {/* Top instrument header */}
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-[12px] font-bold tracking-[2px] text-primary">BIZ × TREND</Text>
        <View className="flex-1 max-w-[180px]">
          <SegmentedControl<MarketMode>
            value={mode}
            onChange={(next) => {
              tick();
              setMode(next);
            }}
            options={[
              { label: "Stocks", value: "stocks" },
              { label: "Crypto", value: "crypto" },
            ]}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh chart"
          onPress={() => {
            tick();
            load(true);
          }}
          className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:bg-secondary"
        >
          <SymbolView {...symbolProps("arrow.clockwise")} size={19} tintColor={colors.foreground} />
        </Pressable>
      </View>

      {/* Favorite ticker strip */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-3" contentContainerStyle={{ gap: 8 }}>
        {favorites.map((fav) => {
          const active = fav === symbol;
          return (
            <Pressable
              key={fav}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                tick();
                selectSymbol(fav);
              }}
              className={cn(
                "min-h-[44px] items-center justify-center rounded-control px-4 active:opacity-80",
                active ? "bg-primary" : "bg-card",
              )}
            >
              <Text className={cn("text-[13px] font-bold", active ? "text-primary-foreground" : "text-foreground")}>
                {mode === "crypto" ? fav.replace(/USDT$/, "") : fav}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Active ticker price + trend badge */}
      <View className="mt-4 flex-row items-end justify-between gap-3">
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-[17px] font-bold text-foreground">{symbol}</Text>
            {data && (
              <View style={{ backgroundColor: trendBg }} className="rounded-md px-2 py-0.5">
                <Text style={{ color: trendColor }} className="text-[11px] font-bold">
                  {trendLabel}
                </Text>
              </View>
            )}
          </View>
          {data ? (
            <View className="mt-1 flex-row items-center gap-2.5">
              <DisplayText
                size={34}
                weight="800"
                fit
                style={{ color: colors.foreground, fontVariant: ["tabular-nums"] }}
              >
                {formatPrice(data.price)}
              </DisplayText>
              <Text
                style={{ color: isUp ? sig.bull : sig.bear, fontVariant: ["tabular-nums"] }}
                className="pt-1 text-[15px] font-bold"
              >
                {formatPct(data.change)}
              </Text>
            </View>
          ) : (
            <View className="mt-2 h-9 w-44 rounded-control bg-muted" />
          )}
        </View>
        {data && <Text className="pb-1 text-[11px] text-muted-foreground">{data.feed}</Text>}
      </View>

      {/* Chart area */}
      <View className="mt-3">
        {loading && !data ? (
          <View className="h-[300px] w-full rounded-control bg-card p-4 justify-between">
            <View className="h-3 w-36 rounded bg-muted" />
            <View className="h-44 w-full rounded bg-muted/60" />
            <View className="h-3 w-48 rounded bg-muted" />
          </View>
        ) : error ? (
          <View className="min-h-[220px] items-center justify-center gap-4 rounded-card bg-card p-6">
            <Text className="text-center text-[15px] text-muted-foreground">{error}</Text>
            <GlassButton label="Retry" prominent onPress={() => load(false)} />
          </View>
        ) : data ? (
          <CandleChart data={data} />
        ) : null}
      </View>

      {/* Timeframe + Confirmation controls */}
      <View className="mt-3 gap-2">
        <SegmentedControl<Timeframe>
          value={tf}
          onChange={(next) => {
            tick();
            setTf(next);
          }}
          options={TIMEFRAMES}
        />

        <View className="flex-row items-center justify-between rounded-control bg-card px-3 py-1">
          <Text className="text-[13px] font-semibold text-muted-foreground">Confirm bars</Text>
          <View className="flex-row items-center gap-1.5">
            {CONFIRM_BARS.map((n) => {
              const selected = pivLen === n;
              return (
                <Pressable
                  key={n}
                  accessibilityRole="button"
                  accessibilityLabel={`${n} candle confirmation`}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    tick();
                    setPivLen(n);
                  }}
                  className={cn(
                    "min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:opacity-80",
                    selected ? "bg-primary" : "bg-secondary",
                  )}
                >
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className={cn("text-[14px] font-bold", selected ? "text-primary-foreground" : "text-foreground")}
                  >
                    {n}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* Trend Levels */}
      {data && (
        <View className="mt-5 rounded-card bg-card p-4">
          <Text className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">Trend Levels</Text>
          <View className="mt-3 flex-row flex-wrap gap-3">
            <LevelTile label="Buy Level" value={formatPrice(data.buyLevel)} accent={sig.bull} />
            <LevelTile label="Sell Level" value={formatPrice(data.sellLevel)} accent={sig.bear} />
            <LevelTile label="Trend Mid" value={formatPrice(data.midLast)} accent={colors.foreground} />
            <LevelTile
              label="VWAP"
              value={data.vwapLast !== null ? formatPrice(data.vwapLast) : "Intraday only"}
              accent={data.vwapLast !== null ? sig.vwap : colors.mutedForeground}
            />
          </View>
        </View>
      )}

      {/* Signal Win Rate */}
      {data && (
        <View className="mt-3 rounded-card bg-card p-4">
          <View className="flex-row items-center justify-between">
            <Text className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">Signal Win Rate</Text>
            <Text className="text-[12px] text-muted-foreground">
              Confirm {data.pivLen} · {Math.round(data.stats.target * 100)}% target
            </Text>
          </View>
          <View className="mt-3 gap-2.5">
            <StatRow label="Bottom Buy" side={data.stats.buy} color={sig.bull} />
            <View className="h-hairline bg-border" />
            <StatRow label="Bottom ★DIV" side={data.stats.buyDiv} color={sig.gold} />
            <View className="h-hairline bg-border" />
            <StatRow label="Top Sell" side={data.stats.sell} color={sig.bear} />
          </View>
        </View>
      )}
    </ScrollView>
  );
}

function LevelTile({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <View className="min-w-[44%] flex-1 rounded-control bg-secondary px-3 py-2.5">
      <Text className="text-[11px] font-medium text-muted-foreground">{label}</Text>
      <Text style={{ color: accent, fontVariant: ["tabular-nums"] }} className="mt-0.5 text-[15px] font-bold">
        {value}
      </Text>
    </View>
  );
}

function StatRow({
  label,
  side,
  color,
}: {
  label: string;
  side: { total: number; wins: number; losses: number; open: number; winRate: number; avgMove: number };
  color: string;
}) {
  const closed = side.wins + side.losses;
  const rateText = closed > 0 ? `${Math.round(side.winRate * 100)}%` : "—";
  return (
    <View className="flex-row items-center justify-between gap-2">
      <View className="flex-1">
        <Text style={{ color }} className="text-[14px] font-bold">
          {label}
        </Text>
        <Text className="text-[12px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
          {side.wins}W · {side.losses}L{side.open > 0 ? ` · ${side.open} open` : ""}
        </Text>
      </View>
      <View className="items-end">
        <Text className="text-[16px] font-extrabold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
          {rateText}
        </Text>
        {closed > 0 && (
          <Text className="text-[11px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
            avg {formatPct(side.avgMove * 100)}
          </Text>
        )}
      </View>
    </View>
  );
}