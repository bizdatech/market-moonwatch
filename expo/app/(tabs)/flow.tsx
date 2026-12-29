import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTabBarClearance } from "@/components/floating-tab-bar";
import { SegmentedControl } from "@/components/native";
import { SparklineSvg } from "@/components/SparklineSvg";
import { GlassButton } from "@/components/ui/GlassButton";
import { Text } from "@/components/ui/Text";
import { getPriceFlow, type GetPriceFlowOutput } from "@/lib/api.gen";
import {
  buildFlowSeries,
  computeLeaders,
  computeSectors,
  direction,
  lastPct,
  windowFlowSeries,
  type FlowSeries,
} from "@/lib/flowMath";
import { formatPct, formatPrice } from "@/lib/format";
import { readable } from "@/lib/layout";
import { isBackendAvailable } from "@/lib/lovable-api";
import { useMarket } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { useSignalColors, useThemeColors } from "@/lib/theme";

type WindowKey = "today" | "1h" | "15m";

const WINDOW_SECONDS: Record<WindowKey, number | null> = {
  today: null,
  "1h": 3600,
  "15m": 900,
};

export default function FlowScreen() {
  const insets = useSafeAreaInsets();
  const tabClearance = useTabBarClearance();
  const router = useRouter();
  const colors = useThemeColors();
  const sig = useSignalColors();
  const { selectSymbol } = useMarket();

  const [raw, setRaw] = useState<GetPriceFlowOutput | null>(null);
  const [win, setWin] = useState<WindowKey>("today");
  const [openSector, setOpenSector] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (!isBackendAvailable()) {
      setLoading(false);
      setRefreshing(false);
      setError("Price Flow is unavailable in this session.");
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await getPriceFlow();
      setRaw(res);
    } catch {
      setError("Could not load US Price Flow.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const series = useMemo(() => {
    if (!raw) return [];
    const list: FlowSeries[] = [];
    for (const r of raw.rows) {
      const s = buildFlowSeries(r.s, r.sector, r.prev, r.t, r.c);
      if (s) list.push(s);
    }
    return list;
  }, [raw]);

  const view = useMemo(() => {
    const sec = WINDOW_SECONDS[win];
    if (!sec) return series;
    return series.map((s) => windowFlowSeries(s, sec)).filter((s): s is FlowSeries => s !== null);
  }, [series, win]);

  const sectors = useMemo(() => computeSectors(view), [view]);
  const movers = useMemo(() => computeLeaders(view, 8), [view]);

  const openChart = (symbol: string, targetMode: "stocks" | "crypto" = "stocks") => {
    if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
    selectSymbol(symbol, targetMode);
    router.navigate("/(tabs)");
  };

  const topPad = Platform.OS === "ios" ? 12 : insets.top + 12;
  const bottomPad = Platform.OS === "web" ? tabClearance + 24 : Platform.OS === "android" ? 28 : 20;

  return (
    <FlatList
      className="flex-1 bg-background"
      data={sectors}
      keyExtractor={(item) => item.sector}
      contentContainerStyle={[readable, { paddingTop: topPad, paddingBottom: bottomPad, paddingHorizontal: 16 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
      ListHeaderComponent={
        <View className="mb-4 gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-[28px] font-extrabold text-foreground">Price Flow</Text>
            <Text className="text-[12px] text-muted-foreground">{view.length} US stocks</Text>
          </View>

          <SegmentedControl<WindowKey>
            value={win}
            onChange={setWin}
            options={[
              { label: "Today", value: "today" },
              { label: "Last 1H", value: "1h" },
              { label: "15 min", value: "15m" },
            ]}
          />

          {/* BTC & ETH pulse strip */}
          {raw && raw.crypto.length > 0 && (
            <View className="flex-row gap-2.5">
              {raw.crypto.map((c) => {
                const up = c.pct >= 0;
                const col = up ? sig.bull : sig.bear;
                return (
                  <Pressable
                    key={c.symbol}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${c.symbol} chart`}
                    onPress={() => openChart(`${c.symbol}USDT`, "crypto")}
                    className="min-h-[64px] flex-1 flex-row items-center justify-between rounded-card bg-card px-3.5 py-2.5 active:opacity-80"
                  >
                    <View>
                      <Text className="text-[13px] font-bold text-foreground">{c.symbol}</Text>
                      <Text className="text-[12px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                        {formatPrice(c.price)}
                      </Text>
                      <Text style={{ color: col, fontVariant: ["tabular-nums"] }} className="text-[12px] font-bold">
                        {formatPct(c.pct)}
                      </Text>
                    </View>
                    <SparklineSvg data={c.spark} color={col} width={52} height={24} />
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* Top Bulls & Bears horizontal movers */}
          {(movers.bulls.length > 0 || movers.bears.length > 0) && (
            <View className="gap-2">
              <Text className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground">Top Movers</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {[...movers.bulls, ...movers.bears].map((m) => {
                  const pct = lastPct(m);
                  const bull = pct >= 0;
                  return (
                    <Pressable
                      key={m.symbol}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${m.symbol} chart`}
                      onPress={() => openChart(m.symbol, "stocks")}
                      style={{ backgroundColor: bull ? sig.bullSoft : sig.bearSoft }}
                      className="min-h-[54px] min-w-[96px] justify-center rounded-control px-3 py-2 active:opacity-80"
                    >
                      <Text className="text-[13px] font-extrabold text-foreground">{m.symbol}</Text>
                      <Text className="text-[11px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                        {formatPrice(m.last)}
                      </Text>
                      <Text
                        style={{ color: bull ? sig.bull : sig.bear, fontVariant: ["tabular-nums"] }}
                        className="text-[12px] font-bold"
                      >
                        {formatPct(pct)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {error ? (
            <View className="items-center gap-3 rounded-card bg-card p-5">
              <Text className="text-center text-[14px] text-muted-foreground">{error}</Text>
              <GlassButton label="Retry" prominent onPress={() => load(false)} />
            </View>
          ) : null}

          {loading && !raw ? (
            <View className="gap-2.5">
              {[0, 1, 2, 3, 4].map((i) => (
                <View key={i} className="h-16 rounded-card bg-card p-4">
                  <View className="h-4 w-40 rounded bg-muted" />
                </View>
              ))}
            </View>
          ) : (
            <Text className="pt-1 text-[12px] font-bold uppercase tracking-wider text-muted-foreground">
              Industry Flow · Tap to expand
            </Text>
          )}
        </View>
      }
      renderItem={({ item }) => {
        const expanded = openSector === item.sector;
        const dir = direction(item.median);
        const medColor = dir === "bull" ? sig.bull : dir === "bear" ? sig.bear : colors.mutedForeground;
        return (
          <View className="mb-2.5 overflow-hidden rounded-card bg-card">
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => {
                if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
                setOpenSector((cur) => (cur === item.sector ? null : item.sector));
              }}
              className="min-h-[60px] flex-row items-center justify-between gap-3 px-4 py-3 active:bg-secondary/60"
            >
              <View className="flex-1">
                <Text className="text-[15px] font-bold text-foreground">{item.sector}</Text>
                <Text className="mt-0.5 text-[12px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                  {item.up} up · {item.down} down{item.flat > 0 ? ` · ${item.flat} flat` : ""}
                </Text>
              </View>
              <Text style={{ color: medColor, fontVariant: ["tabular-nums"] }} className="text-[16px] font-extrabold">
                {formatPct(item.median)}
              </Text>
              <SymbolView
                {...symbolProps(expanded ? "chevron.up" : "chevron.down")}
                size={14}
                tintColor={colors.mutedForeground}
              />
            </Pressable>

            {expanded && (
              <View className="border-t border-border px-3 py-1">
                {item.stocks.map((st, idx) => {
                  const pct = lastPct(st);
                  const d = direction(pct);
                  const col = d === "bull" ? sig.bull : d === "bear" ? sig.bear : colors.mutedForeground;
                  return (
                    <View key={st.symbol}>
                      {idx > 0 && <View className="h-hairline bg-border" />}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${st.symbol} chart`}
                        onPress={() => openChart(st.symbol, "stocks")}
                        className="min-h-[44px] flex-row items-center justify-between gap-2 px-1 py-2 active:bg-secondary/60"
                      >
                        <Text className="flex-1 text-[14px] font-bold text-foreground">{st.symbol}</Text>
                        <Text className="text-[13px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                          {formatPrice(st.last)}
                        </Text>
                        <Text
                          style={{ color: col, fontVariant: ["tabular-nums"] }}
                          className="min-w-[68px] text-right text-[13px] font-bold"
                        >
                          {formatPct(pct)}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        );
      }}
    />
  );
}