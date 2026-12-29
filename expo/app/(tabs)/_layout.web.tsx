import { Tabs } from "expo-router/js-tabs";
import { SymbolView } from "expo-symbols";

import { FloatingTabBar } from "@/components/floating-tab-bar";
import { TAB_ACCENT, TABS } from "@/lib/tabs";
import { useAppColorScheme } from "@/lib/theme";

export default function TabsLayoutWeb() {
  const scheme = useAppColorScheme();

  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: TAB_ACCENT[scheme],
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color, size }) => (
              <SymbolView name={{ web: tab.web }} tintColor={color} size={size} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}