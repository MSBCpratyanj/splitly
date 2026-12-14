import { router, useLocalSearchParams } from "expo-router";
import { Settings, UserPlus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/auth";
import { useApi } from "@/hooks";
import { formatMoney } from "@/money";
import { space, useColors } from "@/theme";
import type { Expense, GroupDetail } from "@/types";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { ExpenseList } from "@/ui/ExpenseList";
import { Fab } from "@/ui/Fab";
import { Header } from "@/ui/Header";
import { Card, Empty, ErrorView, Loading, Row, SectionTitle } from "@/ui/List";
import { Segmented } from "@/ui/Segmented";
import { Text } from "@/ui/Text";
import { Bills } from "@/ui/Bills";
import { SpendingView } from "@/ui/SpendingView";
import { useToast } from "@/ui/Toast";
import { Whiteboard } from "@/ui/Whiteboard";
import { RemindButton, UpiPayButton } from "@/ui/Pay";

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { user: me } = useAuth();
  const group = useApi<GroupDetail>(`/groups/${id}/`);
  const expenses = useApi<Expense[]>(`/expenses/?group=${id}`);
  const toast = useToast();
  const [tab, setTab] = useState<"expenses" | "balances" | "bills" | "notes" | "spending">("expenses");
  const g = group.data;
  const mine = g ? Object.entries(g.my_balance) : [];
  const settleParams = (d?: { from_user: number; to_user: number; amount: string; currency: string }) =>
    `/settle?group=${id}` + (d ? `&from=${d.from_user}&to=${d.to_user}&amount=${d.amount}&currency=${d.currency}` : "");

  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title={g?.name ?? "Group"} right={
        <View style={{ flexDirection: "row" }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Add a person to this group" hitSlop={4} onPress={() => router.push(`/group/${id}/add-member`)}
                     style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <UserPlus size={22} color={c.ink} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Group settings" hitSlop={4} onPress={() => router.push(`/group/${id}/settings`)}
                     style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Settings size={22} color={c.ink} />
          </Pressable>
        </View>
      } />
      {group.error ? <ErrorView message={group.error} onRetry={group.reload} /> : !g ? <Loading /> : (
        <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l, paddingBottom: insets.bottom + 110 }}
                    refreshControl={<RefreshControl refreshing={group.refreshing} onRefresh={() => { group.refresh(); expenses.refresh(); }} tintColor={c.ink} />}>
          <View style={{ gap: 4 }}>
            <Text tone="muted">{g.members.length} {g.members.length === 1 ? "person" : "people"}</Text>
            {mine.length === 0 ? <Text variant="heading">You're settled up</Text> : mine.map(([cur, a]) => (
              <Text key={cur} variant="heading" tone={Number(a) > 0 ? "good" : "error"}>
                {Number(a) > 0 ? "You get back " : "You owe "}{formatMoney(Math.abs(Number(a)), cur)}
              </Text>
            ))}
          </View>
          <Button kind="accent" title="Settle up" onPress={() => router.push(settleParams())} />
          <Segmented scroll value={tab} onChange={setTab} options={[
            { value: "expenses", label: "Expenses" }, { value: "balances", label: "Balances" }, { value: "bills", label: "Bills" },
            { value: "notes", label: "Notes" }, { value: "spending", label: "Spending" }]} />

          {tab === "bills" ? <Bills groupId={id} toast={toast} /> : tab === "notes" ? <Whiteboard groupId={id} /> : tab === "spending" ? <SpendingView groupId={Number(id)} /> : tab === "expenses" ? (
            expenses.error ? <ErrorView message={expenses.error} onRetry={expenses.reload} /> : !expenses.data ? <Loading /> :
              expenses.data.length === 0 ? <Empty art="expenses" title="No expenses yet" body="Tap Add expense to record the first one." /> :
                <ExpenseList expenses={expenses.data} showGroup={false} />
          ) : (
            <>
              <SectionTitle>Everyone's balance</SectionTitle>
              <Card>
                {g.members.map((m, i) => {
                  const rows = g.balances.filter((b) => b.user === m.id);
                  return (
                    <Row key={m.id} first={i === 0} left={<Avatar id={m.id} name={m.name} url={m.avatar_url} />}
                         title={m.id === me!.id ? "You" : m.name} subtitle={m.registered ? undefined : "invited"}
                         right={rows.length === 0 ? <Text variant="small" tone="muted">settled up</Text> : (
                           <View style={{ alignItems: "flex-end" }}>
                             {rows.map((b) => (
                               <Text key={b.currency} variant="small" tone={Number(b.amount) > 0 ? "good" : "error"}>
                                 {Number(b.amount) > 0 ? "gets back " : "owes "}{formatMoney(Math.abs(Number(b.amount)), b.currency)}
                               </Text>
                             ))}
                           </View>
                         )} />
                  );
                })}
              </Card>
              <SectionTitle>Suggested payments</SectionTitle>
              {g.debts.length === 0 ? <Text tone="muted">Nobody owes anything.</Text> : (
                <Card>
                  {g.debts.map((d, i) => (
                    <Row key={i} first={i === 0}
                         title={`${d.from_user === me!.id ? "You pay" : `${d.from_name} pays`} ${d.to_user === me!.id ? "you" : d.to_name}`}
                         subtitle={formatMoney(d.amount, d.currency)}
                         right={(d.from_user === me!.id || d.to_user === me!.id)
                           ? <Button small kind="secondary" title="Record" accessibilityLabel={`Record payment of ${formatMoney(d.amount, d.currency)}`} onPress={() => router.push(settleParams(d))} />
                           : <View />} />
                  ))}
                </Card>
              )}
              {g.debts.some((d) => d.from_user === me!.id || d.to_user === me!.id) && (
                <View style={{ gap: space.s }}>
                  {g.debts.filter((d) => d.from_user === me!.id && d.currency === "INR").map((d, i) => {
                    const to = g.members.find((m) => m.id === d.to_user);
                    return <UpiPayButton key={`p${i}`} upiId={to?.upi_id} name={d.to_name} amount={d.amount} currency={d.currency} note={`Splitly: ${g.name}`}
                                         onRecord={() => router.push(settleParams(d))} />;
                  })}
                  {[...new Set(g.debts.filter((d) => d.to_user === me!.id).map((d) => d.from_user))].map((uid) => {
                    const who = g.members.find((m) => m.id === uid);
                    return who ? <RemindButton key={`r${uid}`} userId={uid} name={who.name} /> : null;
                  })}
                </View>
              )}
              {g.simplify_debts && g.saved_payments > 0 && (
                <Text variant="small" tone="muted">Simplified: {g.saved_payments} fewer {g.saved_payments === 1 ? "payment" : "payments"} than paying everyone back one by one.</Text>
              )}
            </>
          )}
        </ScrollView>
      )}
      {g && <Fab onPress={() => router.push(`/expense/new?group=${id}`)} />}
    </View>
  );
}
