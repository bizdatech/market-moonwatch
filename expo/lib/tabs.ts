import type { AndroidSymbol, SFSymbol } from "expo-symbols";

export interface AppTab {
  name: string;
  title: string;
  sf: { default: SFSymbol; selected: SFSymbol };
  md: AndroidSymbol;
  web: AndroidSymbol;
}

export const TABS: readonly AppTab[] = [
  {
    name: "index",
    title: "Chart",
    sf: { default: "chart.xyaxis.line", selected: "chart.xyaxis.line" },
    md: "candlestick_chart",
    web: "candlestick_chart",
  },
  {
    name: "markets",
    title: "Markets",
    sf: { default: "star", selected: "star.fill" },
    md: "star",
    web: "star",
  },
  {
    name: "flow",
    title: "Flow",
    sf: { default: "waveform.path.ecg", selected: "waveform.path.ecg" },
    md: "monitoring",
    web: "monitoring",
  },
];

export const TAB_ACCENT = {
  light: "#0284c7",
  dark: "#00b8d9",
} as const;

export const TAB_ACCENT_TINT = {
  light: "#e0f2fe",
  dark: "#0a2c38",
} as const;