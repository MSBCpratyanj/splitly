import type { ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space, useColors } from "../theme";
import { Text } from "./Text";

/** Scrolling page with a large title and pull-to-refresh. `fabSpace` leaves room for the floating Add button. */
export function TabPage({ title, right, children, refreshing = false, onRefresh, fabSpace, header = true }: {
  title: string; right?: ReactNode; children: ReactNode; refreshing?: boolean; onRefresh?: () => void; fabSpace?: boolean; header?: boolean;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.paper }}
      contentContainerStyle={{ paddingTop: header ? insets.top + space.l : space.l, paddingHorizontal: space.l, paddingBottom: fabSpace ? 110 : space.xxl, gap: space.l }}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.ink} colors={[c.ink]} /> : undefined}
    >
      {header && (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.m }}>
          <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
          {right}
        </View>
      )}
      {children}
    </ScrollView>
  );
}
