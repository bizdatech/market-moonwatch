import { NativeTabs } from "expo-router/native-tabs";

import { usePlatformTabsOptions } from "@/components/native";
import { TAB_ACCENT, TAB_ACCENT_TINT, TABS } from "@/lib/tabs";
import { useAppColorScheme } from "@/lib/theme";

export default function TabsLayout() {
  const tabs = usePlatformTabsOptions();
  const scheme = useAppColorScheme();

  return (
    <NativeTabs
      {...tabs}
      tintColor={TAB_ACCENT[scheme]}
      indicatorColor={TAB_ACCENT_TINT[scheme]}
      labelVisibilityMode="labeled"
    >
      {TABS.map((tab) => (
        <NativeTabs.Trigger key={tab.name} name={tab.name}>
          <NativeTabs.Trigger.Icon sf={tab.sf} md={tab.md} />
          <NativeTabs.Trigger.Label>{tab.title}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}