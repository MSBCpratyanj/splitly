import { router, useLocalSearchParams } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApi } from "@/hooks";
import { space, useColors } from "@/theme";
import type { Expense, Friend } from "@/types";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { ExpenseList } from "@/ui/ExpenseList";
import { Fab } from "@/ui/Fab";
import { Header } from "@/ui/Header";
import { BalanceText, Empty, ErrorView, Loading } from "@/ui/List";
import { Text } from "@/ui/Text";

export default function FriendScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const friend = useApi<Friend>(`/friends/${id}/`);
  const expenses = useApi<Expense[]>(`/expenses/?friend=${id}`);
  const f = friend.data;
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title={f?.name ?? "Friend"} />
      {friend.error ? <ErrorView message={friend.error} onRetry={friend.reload} /> : !f ? <Loading /> : (
        <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l, paddingBottom: insets.bottom + 110 }}
                    refreshControl={<RefreshControl refreshing={friend.refreshing} onRefresh={() => { friend.refresh(); expenses.refresh(); }} tintColor={c.ink} />}>
          <View style={{ alignItems: "center", gap: 6 }}>
            <Avatar id={f.id} name={f.name} url={f.avatar_url} size={72} />
            <Text variant="heading">{f.name}</Text>
            <Text variant="small" tone="muted">{f.email}{f.registered ? "" : " (invited)"}</Text>
            <BalanceText balance={f.balance} align="left" />
          </View>
          <Button kind="accent" title="Settle up" onPress={() => router.push(`/settle?friend=${id}`)} />
          <Text variant="small" tone="muted">Everything you share with {f.name}, in groups and outside them.</Text>
          {expenses.error ? <ErrorView message={expenses.error} onRetry={expenses.reload} /> : !expenses.data ? <Loading /> :
            expenses.data.length === 0 ? <Empty title="Nothing shared yet" body={`Add an expense with ${f.name} to get started.`} /> :
              <ExpenseList expenses={expenses.data} />}
        </ScrollView>
      )}
      {f && <Fab onPress={() => router.push(`/expense/new?friend=${id}`)} />}
    </View>
  );
}
