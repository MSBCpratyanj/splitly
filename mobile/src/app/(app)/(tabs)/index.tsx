import { router, useFocusEffect } from "expo-router";
import { Bell, Search } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Pressable } from "react-native";
import { api } from "@/api";
import { View } from "react-native";
import { useAuth } from "@/auth";
import { useApi } from "@/hooks";
import { GroupIcon } from "@/icons";
import { formatMap, formatMoney } from "@/money";
import { radius, space, useColors } from "@/theme";
import type { Activity, Converted, CurrencyMap, Friend, Group } from "@/types";
import { Avatar } from "@/ui/Avatar";
import { Fab } from "@/ui/Fab";
import { BalanceText, Card, Empty, ErrorView, Loading, Row, SectionTitle } from "@/ui/List";
import { TabPage } from "@/ui/TabPage";
import { Text } from "@/ui/Text";
import { ActivityList } from "@/ui/ActivityList";

interface Totals {
  you_are_owed: CurrencyMap;
  you_owe: CurrencyMap;
  default_currency: string;
  you_are_owed_converted: Converted | null;
  you_owe_converted: Converted | null;
}

/** One comparable number per side for the bar: the single currency, or the converted estimate. */
const side = (m: CurrencyMap, conv: Converted | null) => {
  const e = Object.entries(m);
  if (e.length === 0) return 0;
  if (e.length === 1) return Number(e[0][1]);
  return conv?.amount != null ? Number(conv.amount) : e.reduce((a, [, v]) => a + Number(v), 0);
};

export default function Home() {
  const c = useColors();
  const { user } = useAuth();
  const totals = useApi<Totals>("/dashboard/");
  const friends = useApi<Friend[]>("/friends/");
  const groups = useApi<Group[]>("/groups/");
  const activity = useApi<Activity[]>("/activity/?limit=5");
  const refreshing = totals.refreshing || friends.refreshing;
  const refresh = () => { totals.refresh(); friends.refresh(); groups.refresh(); activity.refresh(); };
  const [unread, setUnread] = useState(0);
  useFocusEffect(useCallback(() => {
    api<{ unread: number }>("/notifications/").then((r) => setUnread(r.unread)).catch(() => undefined);
  }, []));
  const iconBtn = { width: 44, height: 44, borderRadius: 22, alignItems: "center" as const, justifyContent: "center" as const };
  const headerRight = (
    <View style={{ flexDirection: "row", gap: 2 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Search expenses" onPress={() => router.push("/search")} style={iconBtn}>
        <Search size={22} color={c.ink} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={unread ? `Activity, ${unread} new` : "Activity"} onPress={() => router.push("/activity")} style={iconBtn}>
        <Bell size={22} color={c.ink} />
        {unread > 0 && (
          <View style={{ position: "absolute", top: 6, right: 4, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: c.marigold, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#1e2b2f", fontSize: 11, lineHeight: 13, fontFamily: "AtkinsonHyperlegibleNext_700Bold" }}>{unread > 9 ? "9+" : unread}</Text>
          </View>
        )}
      </Pressable>
    </View>
  );

  const t = totals.data;
  const owed = t ? side(t.you_are_owed, t.you_are_owed_converted) : 0;
  const owe = t ? side(t.you_owe, t.you_owe_converted) : 0;
  const pct = owed + owe > 0 ? (owed / (owed + owe)) * 100 : 50;
  const owesYou = (friends.data ?? []).filter((f) => Object.values(f.balance).some((v) => Number(v) > 0));
  const youOwe = (friends.data ?? []).filter((f) => Object.values(f.balance).some((v) => Number(v) < 0));
  const empty = groups.data?.length === 0 && friends.data?.length === 0;

  return (
    <View style={{ flex: 1 }}>
      <TabPage title={`Hi ${user?.name.split(" ")[0] ?? ""}`} right={headerRight} refreshing={refreshing} onRefresh={refresh} fabSpace>
        {totals.error ? <ErrorView message={totals.error} onRetry={totals.reload} /> : !t ? <Loading /> : (
          // The tally: what comes to you against what you owe.
          <View style={{ backgroundColor: c.sheet, borderColor: c.line, borderWidth: 0.5, borderRadius: radius.l, padding: space.l, gap: space.m }}
                accessibilityLabel={`Owed to you ${Object.keys(t.you_are_owed).length ? formatMap(t.you_are_owed) : "nothing"}. You owe ${Object.keys(t.you_owe).length ? formatMap(t.you_owe) : "nothing"}.`}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.m }}>
              <View style={{ flex: 1 }}>
                <Text variant="small" tone="muted">Owed to you</Text>
                <Text variant="heading" tone={owed ? "good" : "muted"} style={{ fontSize: 24, lineHeight: 30 }}>
                  {Object.keys(t.you_are_owed).length ? formatMap(t.you_are_owed) : "Nothing"}
                </Text>
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Text variant="small" tone="muted">You owe</Text>
                <Text variant="heading" tone={owe ? "error" : "muted"} style={{ fontSize: 24, lineHeight: 30, textAlign: "right" }}>
                  {Object.keys(t.you_owe).length ? formatMap(t.you_owe) : "Nothing"}
                </Text>
              </View>
            </View>
            <View style={{ height: 12, borderRadius: 99, backgroundColor: c.lineSoft, flexDirection: "row", overflow: "hidden" }}>
              {owed + owe > 0 && <>
                <View style={{ width: `${pct}%`, backgroundColor: c.jade }} />
                <View style={{ flex: 1, backgroundColor: c.raspberry }} />
              </>}
            </View>
            <Text variant="small" tone="muted">
              {owed + owe === 0 ? "You're settled up with everyone." :
                `Overall, you ${owed >= owe ? "get back" : "owe"} ${formatMoney(Math.abs(owed - owe), (Object.keys(t.you_are_owed)[0] ?? Object.keys(t.you_owe)[0] ?? t.default_currency))}.`}
            </Text>
          </View>
        )}

        {empty ? (
          <Empty title="Start with a group or a friend" body="Make a group for a trip, your flat or a couple, or add one friend. Then add what you spend."
                 action={<View style={{ flexDirection: "row", gap: 16 }}><Text tone="link" onPress={() => router.push("/group/new")}>New group</Text><Text tone="link" onPress={() => router.push("/friend/new")}>Add friend</Text></View>} />
        ) : (
          <>
            {owesYou.length > 0 && <>
              <SectionTitle>Owe you money</SectionTitle>
              <Card>{owesYou.map((f, i) => (
                <Row key={f.id} first={i === 0} left={<Avatar id={f.id} name={f.name} url={f.avatar_url} />} title={f.name}
                     right={<BalanceText balance={f.balance} />} onPress={() => router.push(`/friend/${f.id}`)} />
              ))}</Card>
            </>}
            {youOwe.length > 0 && <>
              <SectionTitle>You owe them</SectionTitle>
              <Card>{youOwe.map((f, i) => (
                <Row key={f.id} first={i === 0} left={<Avatar id={f.id} name={f.name} url={f.avatar_url} />} title={f.name}
                     right={<BalanceText balance={f.balance} />} onPress={() => router.push(`/friend/${f.id}`)} />
              ))}</Card>
            </>}
            {(groups.data?.length ?? 0) > 0 && <>
              <SectionTitle>Your groups</SectionTitle>
              <Card>{groups.data!.slice(0, 5).map((g, i) => (
                <Row key={g.id} first={i === 0} left={<View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.lineSoft, alignItems: "center", justifyContent: "center" }}><GroupIcon type={g.group_type} /></View>}
                     title={g.name} subtitle={`${g.members.length} ${g.members.length === 1 ? "person" : "people"}`}
                     right={<BalanceText balance={g.my_balance} owedText="you get back" />} onPress={() => router.push(`/group/${g.id}`)} />
              ))}</Card>
            </>}
            {(activity.data?.length ?? 0) > 0 && <>
              <SectionTitle action={<Text tone="link" onPress={() => router.push("/activity")}>See all</Text>}>Recent activity</SectionTitle>
              <ActivityList items={activity.data!} />
            </>}
          </>
        )}
      </TabPage>
      {!empty && <Fab onPress={() => router.push("/expense/new")} />}
    </View>
  );
}
