import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { api } from "@/api";
import { useApi } from "@/hooks";
import { space, useColors } from "@/theme";
import type { Activity } from "@/types";
import { ActivityList } from "@/ui/ActivityList";
import { Header } from "@/ui/Header";
import { Empty, ErrorView, Loading } from "@/ui/List";

/** Everything that happened in your groups and with friends. Opening it clears the unread badge on Home. */
export default function ActivityScreen() {
  const c = useColors();
  const { data, error, refreshing, refresh, reload } = useApi<Activity[]>("/activity/?limit=100");
  useFocusEffect(useCallback(() => {
    api("/notifications/", { method: "POST" }).catch(() => undefined);
  }, []));
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="Activity" />
      <ScrollView contentContainerStyle={{ padding: space.l, paddingBottom: space.xxl }}
                  refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.ink} />}>
        {error ? <ErrorView message={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0 ? (
          <Empty title="Nothing here yet" body="Expenses, payments and comments from you and your friends show up here." />
        ) : <ActivityList items={data} />}
      </ScrollView>
    </View>
  );
}
