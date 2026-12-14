import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApi } from "@/hooks";
import { space, useColors } from "@/theme";
import type { Group } from "@/types";
import { Header } from "@/ui/Header";
import { SpendingView } from "@/ui/SpendingView";

/** Your share of spending across all groups and friends, by month and category. */
export default function SpendingScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const groups = useApi<Group[]>("/groups/");
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="Spending" />
      <ScrollView contentContainerStyle={{ padding: space.l, paddingBottom: insets.bottom + space.xxl }}>
        <SpendingView groups={groups.data ?? []} />
      </ScrollView>
    </View>
  );
}
