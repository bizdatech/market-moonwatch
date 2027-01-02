import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type MarketMode = "stocks" | "crypto";
export type Timeframe = "15m" | "1h" | "4h" | "1d";
export type ConfirmBars = 5 | 4 | 3 | 2;

const STORAGE_KEY = "biztrend_native_prefs_v1";

export const DEFAULT_STOCKS = ["AXTI", "NVDA", "AMAT", "MRVL", "WDC", "SPOT", "SOFI", "TSLA"];
export const DEFAULT_CRYPTO = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT"];

interface PersistedState {
  stockFavs: string[];
  cryptoFavs: string[];
  pivLen: ConfirmBars;
  tf: Timeframe;
}

interface MarketContextValue {
  mode: MarketMode;
  symbol: string;
  tf: Timeframe;
  pivLen: ConfirmBars;
  favorites: string[];
  stockFavs: string[];
  cryptoFavs: string[];
  setMode: (mode: MarketMode) => void;
  selectSymbol: (symbol: string, targetMode?: MarketMode) => void;
  setTf: (tf: Timeframe) => void;
  setPivLen: (pivLen: ConfirmBars) => void;
  addFavorite: (symbol: string, targetMode?: MarketMode) => void;
  removeFavorite: (symbol: string, targetMode?: MarketMode) => void;
}

const MarketContext = createContext<MarketContextValue | null>(null);

export function normalizeSymbol(raw: string, mode: MarketMode): string {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, "");
  if (!clean) return "";
  return mode === "crypto" && !clean.endsWith("USDT") ? `${clean}USDT` : clean;
}

export function MarketProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<MarketMode>("stocks");
  const [stockSymbol, setStockSymbol] = useState("AXTI");
  const [cryptoSymbol, setCryptoSymbol] = useState("BTCUSDT");
  const [tf, setTfState] = useState<Timeframe>("1d");
  const [pivLen, setPivLenState] = useState<ConfirmBars>(5);
  const [stockFavs, setStockFavs] = useState<string[]>(DEFAULT_STOCKS);
  const [cryptoFavs, setCryptoFavs] = useState<string[]>(DEFAULT_CRYPTO);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        if (Array.isArray(parsed.stockFavs) && parsed.stockFavs.length) setStockFavs(parsed.stockFavs);
        if (Array.isArray(parsed.cryptoFavs) && parsed.cryptoFavs.length) setCryptoFavs(parsed.cryptoFavs);
        if (parsed.pivLen === 2 || parsed.pivLen === 3 || parsed.pivLen === 4 || parsed.pivLen === 5) {
          setPivLenState(parsed.pivLen);
        }
        if (parsed.tf === "15m" || parsed.tf === "1h" || parsed.tf === "4h" || parsed.tf === "1d") {
          setTfState(parsed.tf);
        }
      })
      .catch(() => {})
      .finally(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const payload: PersistedState = { stockFavs, cryptoFavs, pivLen, tf };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload)).catch(() => {});
  }, [hydrated, stockFavs, cryptoFavs, pivLen, tf]);

  const setMode = useCallback((next: MarketMode) => {
    setModeState(next);
  }, []);

  const selectSymbol = useCallback(
    (raw: string, targetMode?: MarketMode) => {
      const m = targetMode ?? mode;
      const sym = normalizeSymbol(raw, m);
      if (!sym) return;
      if (targetMode) setModeState(targetMode);
      if (m === "crypto") setCryptoSymbol(sym);
      else setStockSymbol(sym);
    },
    [mode],
  );

  const addFavorite = useCallback(
    (raw: string, targetMode?: MarketMode) => {
      const m = targetMode ?? mode;
      const sym = normalizeSymbol(raw, m);
      if (!sym) return;
      if (m === "crypto") {
        setCryptoFavs((prev) => (prev.includes(sym) ? prev : [sym, ...prev]));
      } else {
        setStockFavs((prev) => (prev.includes(sym) ? prev : [sym, ...prev]));
      }
    },
    [mode],
  );

  const removeFavorite = useCallback(
    (sym: string, targetMode?: MarketMode) => {
      const m = targetMode ?? mode;
      if (m === "crypto") setCryptoFavs((prev) => prev.filter((x) => x !== sym));
      else setStockFavs((prev) => prev.filter((x) => x !== sym));
    },
    [mode],
  );

  return (
    <MarketContext.Provider
      value={{
        mode,
        symbol: mode === "crypto" ? cryptoSymbol : stockSymbol,
        tf,
        pivLen,
        favorites: mode === "crypto" ? cryptoFavs : stockFavs,
        stockFavs,
        cryptoFavs,
        setMode,
        selectSymbol,
        setTf: setTfState,
        setPivLen: setPivLenState,
        addFavorite,
        removeFavorite,
      }}
    >
      {children}
    </MarketContext.Provider>
  );
}

export function useMarket(): MarketContextValue {
  const ctx = useContext(MarketContext);
  if (!ctx) throw new Error("useMarket must be used inside MarketProvider");
  return ctx;
}