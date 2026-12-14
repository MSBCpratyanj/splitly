import { router, useLocalSearchParams } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/api";
import { useApi } from "@/hooks";
import { mapSign } from "@/money";
import { confirm } from "@/ui/confirm";
import { RemindButton, UpiPayButton } from "@/ui/Pay";
import { useToast } from "@/ui/Toast";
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
  const toast = useToast();
  const f = friend.data;
  const sign = f ? mapSign(f.balance) : 0;
  // What you owe in rupees, for Pay with UPI (only when you owe in one currency).
  const owedInr = f && sign === -1 && f.balance.INR && Number(f.balance.INR) < 0 ? String(Math.abs(Number(f.balance.INR))) : "";
  const remove = async () => {
    if (!f || !(await confirm(`Remove ${f.name}?`, `${f.name} will no longer be in your friends list. Shared groups aren't affected.`, "Remove"))) return;
    try {
      await api(`/friends/${f.id}/remove/`, { method: "DELETE" });
      toast(`${f.name} removed`);
      router.replace("/friends");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not remove.");
    }
  };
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
          <Button kind={owedInr && f.upi_id ? "secondary" : "accent"} title="Settle up" onPress={() => router.push(`/settle?friend=${id}`)} />
          {(owedInr || sign === 1) && (
            <View style={{ flexDirection: "row", gap: space.s, justifyContent: "center" }}>
              {owedInr ? <UpiPayButton upiId={f.upi_id} name={f.name} amount={owedInr} currency="INR" note="Splitly settle up"
                                       onRecord={() => router.push(`/settle?friend=${id}`)} /> : null}
              {sign === 1 && <RemindButton userId={f.id} name={f.name} />}
            </View>
          )}
          <Text variant="small" tone="muted">Everything you share with {f.name}, in groups and outside them.</Text>
          {expenses.error ? <ErrorView message={expenses.error} onRetry={expenses.reload} /> : !expenses.data ? <Loading /> :
            expenses.data.length === 0 ? <Empty art="expenses" title="Nothing shared yet" body={`Add an expense with ${f.name} to get started.`} /> :
              <ExpenseList expenses={expenses.data} />}
          {sign === 0 && <Button kind="link" title={`Remove ${f.name} from friends`} onPress={remove} />}
        </ScrollView>
      )}
      {f && <Fab onPress={() => router.push(`/expense/new?friend=${id}`)} />}
    </View>
  );
}
