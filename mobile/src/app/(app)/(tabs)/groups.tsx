import { router } from "expo-router";
import { Plus } from "lucide-react-native";
import { View } from "react-native";
import { useApi } from "@/hooks";
import { GroupIcon } from "@/icons";
import { useColors } from "@/theme";
import type { Group } from "@/types";
import { Button } from "@/ui/Button";
import { BalanceText, Card, Empty, ErrorView, Loading, Row } from "@/ui/List";
import { TabPage } from "@/ui/TabPage";

export default function Groups() {
  const c = useColors();
  const { data, error, refreshing, refresh, reload } = useApi<Group[]>("/groups/");
  return (
    <TabPage title="Groups" refreshing={refreshing} onRefresh={refresh}
             right={<Button small kind="secondary" title="New group" icon={<Plus size={16} color={c.ink} />} onPress={() => router.push("/group/new")} />}>
      {error ? <ErrorView message={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0 ? (
        <Empty art="groups" title="No groups yet" body="Groups are for trips, flats and couples: everyone sees the same expenses and balances."
               action={<Button title="Start a group" onPress={() => router.push("/group/new")} />} />
      ) : (
        <Card>
          {data.map((g, i) => (
            <Row key={g.id} first={i === 0}
                 left={<View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.lineSoft, alignItems: "center", justifyContent: "center" }}><GroupIcon type={g.group_type} /></View>}
                 title={g.name} subtitle={`${g.members.length} ${g.members.length === 1 ? "person" : "people"}`}
                 right={<BalanceText balance={g.my_balance} owedText="you get back" />} onPress={() => router.push(`/group/${g.id}`)} />
          ))}
        </Card>
      )}
      <Button kind="link" title="Got an invite link? Join a group" onPress={() => router.push("/join")} />
    </TabPage>
  );
}
