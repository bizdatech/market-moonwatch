import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// BizTrend Native: a precision cockpit trading instrument with live candlesticks, 5/4/3/2 pivot confirmation, and 12-sector Price Flow.
// Hex mirror of the RGB channels in global.css — change a token in both places.
export const palette = {
  light: {
    background: "#f5f7fa",
    foreground: "#0f172a",
    card: "#ffffff",
    cardForeground: "#0f172a",
    primary: "#0284c7",
    primaryForeground: "#ffffff",
    secondary: "#e8eef5",
    secondaryForeground: "#0f172a",
    muted: "#e8eef5",
    mutedForeground: "#475569",
    destructive: "#dc2626",
    destructiveForeground: "#ffffff",
    border: "#dde4ee",
    input: "#e8eef5",
  },
  dark: {
    background: "#0b0d11",
    foreground: "#f2f5fa",
    card: "#141821",
    cardForeground: "#f2f5fa",
    primary: "#00b8d9",
    primaryForeground: "#041016",
    secondary: "#1d2330",
    secondaryForeground: "#f2f5fa",
    muted: "#1a202c",
    mutedForeground: "#9aa5b8",
    destructive: "#f43f5e",
    destructiveForeground: "#ffffff",
    border: "#252d3d",
    input: "#1a202c",
  },
} as const;

export const signalPalette = {
  light: {
    bull: "#059669",
    bullSoft: "rgba(5, 150, 105, 0.12)",
    bear: "#dc2626",
    bearSoft: "rgba(220, 38, 38, 0.12)",
    band: "#7c3aed",
    vwap: "#0284c7",
    gold: "#b45309",
    goldSoft: "rgba(180, 83, 9, 0.14)",
    grid: "rgba(15, 23, 42, 0.08)",
  },
  dark: {
    bull: "#10b981",
    bullSoft: "rgba(16, 185, 129, 0.16)",
    bear: "#f43f5e",
    bearSoft: "rgba(244, 63, 94, 0.16)",
    band: "#a855f7",
    vwap: "#00b8d9",
    gold: "#fbbf24",
    goldSoft: "rgba(251, 191, 36, 0.18)",
    grid: "rgba(242, 245, 250, 0.08)",
  },
} as const;

export function useSignalColors() {
  return signalPalette[useAppColorScheme()];
}

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
