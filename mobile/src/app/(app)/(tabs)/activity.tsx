import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { api } from "@/api";
import { useApi } from "@/hooks";
import type { Activity } from "@/types";
import { ActivityList } from "@/ui/ActivityList";
import { Empty, ErrorView, Loading } from "@/ui/List";
import { TabPage } from "@/ui/TabPage";

export default function ActivityTab() {
  const { data, error, refreshing, refresh, reload } = useApi<Activity[]>("/activity/?limit=100");
  // Opening this tab counts as reading everything new (clears the badge).
  useFocusEffect(useCallback(() => {
    api("/notifications/", { method: "POST" }).catch(() => undefined);
  }, []));
  return (
    <TabPage title="Activity" refreshing={refreshing} onRefresh={refresh}>
      {error ? <ErrorView message={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0 ? (
        <Empty title="Nothing here yet" body="Expenses, payments and comments from you and your friends show up here." />
      ) : <ActivityList items={data} />}
    </TabPage>
  );
}
