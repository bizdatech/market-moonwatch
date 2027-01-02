import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTabBarClearance } from "@/components/floating-tab-bar";
import { EmptyState, SegmentedControl } from "@/components/native";
import { SparklineSvg } from "@/components/SparklineSvg";
import { GlassButton } from "@/components/ui/GlassButton";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { getWatchlistQuotes, type GetWatchlistQuotesOutput } from "@/lib/api.gen";
import { formatPct, formatPrice } from "@/lib/format";
import { readable } from "@/lib/layout";
import { isBackendAvailable } from "@/lib/lovable-api";
import { normalizeSymbol, useMarket, type MarketMode } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { useSignalColors, useThemeColors } from "@/lib/theme";

type QuoteItem = GetWatchlistQuotesOutput["quotes"][number];

export default function MarketsScreen() {
  const insets = useSafeAreaInsets();
  const tabClearance = useTabBarClearance();
  const router = useRouter();
  const toast = useToast();
  const colors = useThemeColors();
  const sig = useSignalColors();
  const { mode, symbol: activeSymbol, favorites, setMode, selectSymbol, addFavorite, removeFavorite } = useMarket();

  const [query, setQuery] = useState("");
  const [quotes, setQuotes] = useState<Map<string, QuoteItem>>(new Map());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!favorites.length) {
        setQuotes(new Map());
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (!isBackendAvailable()) {
        setLoading(false);
        setRefreshing(false);
        setError("Live quotes are unavailable in this session.");
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await getWatchlistQuotes({ mode, symbols: favorites });
        setQuotes(new Map(res.quotes.map((q) => [q.symbol, q])));
      } catch {
        setError("Could not refresh watchlist quotes.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [favorites, mode],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const openSymbol = (sym: string) => {
    if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
    selectSymbol(sym, mode);
    router.navigate("/(tabs)");
  };

  const handleSubmitQuery = () => {
    const clean = normalizeSymbol(query, mode);
    if (!clean) return;
    addFavorite(clean, mode);
    setQuery("");
    openSymbol(clean);
  };

  const handleRemove = (sym: string) => {
    removeFavorite(sym, mode);
    toast.show({
      message: `Removed ${sym}`,
      action: { label: "Undo", onPress: () => addFavorite(sym, mode) },
    });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (!q) return favorites;
    return favorites.filter((s) => s.includes(q));
  }, [favorites, query]);

  const topPad = Platform.OS === "ios" ? 12 : insets.top + 12;
  const bottomPad = Platform.OS === "web" ? tabClearance + 24 : Platform.OS === "android" ? 28 : 20;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="bg-background"
    >
      <FlatList
        data={filtered}
        keyExtractor={(item) => item}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[readable, { paddingTop: topPad, paddingBottom: bottomPad, paddingHorizontal: 16 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View className="mb-4 gap-3">
            <View className="flex-row items-center justify-between">
              <Text className="text-[28px] font-extrabold text-foreground">Markets</Text>
              <Text className="text-[12px] text-muted-foreground">{favorites.length} saved</Text>
            </View>

            <SegmentedControl<MarketMode>
              value={mode}
              onChange={(next) => {
                setMode(next);
                setQuery("");
              }}
              options={[
                { label: "Stocks", value: "stocks" },
                { label: "Crypto", value: "crypto" },
              ]}
            />

            <View className="flex-row items-center gap-2">
              <View className="flex-1">
                <Input
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={handleSubmitQuery}
                  placeholder={mode === "crypto" ? "Add pair (e.g. SOL, AVAX)" : "Add ticker (e.g. AAPL, AMD)"}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="go"
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open and add symbol"
                onPress={handleSubmitQuery}
                className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control bg-primary px-4 active:opacity-80"
              >
                <Text className="text-[14px] font-bold text-primary-foreground">Open</Text>
              </Pressable>
            </View>

            {error ? (
              <View className="flex-row items-center justify-between rounded-control bg-card p-3">
                <Text className="flex-1 text-[13px] text-muted-foreground">{error}</Text>
                <GlassButton label="Retry" onPress={() => load(false)} />
              </View>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
        renderItem={({ item }) => {
          const q = quotes.get(item);
          const isUp = (q?.pct ?? 0) >= 0;
          const moveColor = q ? (isUp ? sig.bull : sig.bear) : colors.mutedForeground;
          const isCurrent = item === activeSymbol;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${item} chart`}
              onPress={() => openSymbol(item)}
              className="min-h-[60px] flex-row items-center justify-between gap-3 py-3 active:bg-secondary/60"
            >
              <View className="flex-1">
                <View className="flex-row items-center gap-2">
                  <Text className="text-[16px] font-bold text-foreground">
                    {mode === "crypto" ? item.replace(/USDT$/, "") : item}
                  </Text>
                  {isCurrent && (
                    <View className="rounded bg-primary/15 px-1.5 py-0.5">
                      <Text className="text-[10px] font-bold text-primary">ACTIVE</Text>
                    </View>
                  )}
                </View>
                <Text className="text-[12px] text-muted-foreground">{mode === "crypto" ? item : "US Equity"}</Text>
              </View>

              {q && q.spark.length > 1 ? (
                <SparklineSvg data={q.spark} color={moveColor} />
              ) : loading ? (
                <View className="h-6 w-16 rounded bg-muted" />
              ) : null}

              <View className="min-w-[82px] items-end">
                {q ? (
                  <>
                    <Text className="text-[15px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                      {formatPrice(q.price)}
                    </Text>
                    <Text style={{ color: moveColor, fontVariant: ["tabular-nums"] }} className="text-[12px] font-bold">
                      {formatPct(q.pct)}
                    </Text>
                  </>
                ) : loading ? (
                  <View className="h-4 w-16 rounded bg-muted" />
                ) : (
                  <Text className="text-[13px] text-muted-foreground">—</Text>
                )}
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${item} from watchlist`}
                onPress={() => handleRemove(item)}
                className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:bg-secondary"
              >
                <SymbolView {...symbolProps("xmark")} size={14} tintColor={colors.mutedForeground} />
              </Pressable>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            title="No tickers saved yet"
            description="Type a stock or crypto symbol above to open its chart and save it here."
          />
        }
      />
    </KeyboardAvoidingView>
  );
}