import { router } from "expo-router";
import { UserPlus } from "lucide-react-native";
import { useApi } from "@/hooks";
import { useColors } from "@/theme";
import type { Friend } from "@/types";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { BalanceText, Card, Empty, ErrorView, Loading, Row } from "@/ui/List";
import { TabPage } from "@/ui/TabPage";

export default function Friends() {
  const c = useColors();
  const { data, error, refreshing, refresh, reload } = useApi<Friend[]>("/friends/");
  return (
    <TabPage title="Friends" refreshing={refreshing} onRefresh={refresh}
             right={<Button small kind="secondary" title="Add friend" icon={<UserPlus size={16} color={c.ink} />} onPress={() => router.push("/friend/new")} />}>
      {error ? <ErrorView message={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0 ? (
        <Empty art="groups" title="No friends yet" body="Add someone you share costs with. If they're not on Splitly, we'll email them an invite."
               action={<Button title="Add a friend" onPress={() => router.push("/friend/new")} />} />
      ) : (
        <Card>
          {data.map((f, i) => (
            <Row key={f.id} first={i === 0} left={<Avatar id={f.id} name={f.name} url={f.avatar_url} size={44} />}
                 title={f.name} subtitle={f.registered ? f.email : `${f.email} (invited)`}
                 right={<BalanceText balance={f.balance} />} onPress={() => router.push(`/friend/${f.id}`)} />
          ))}
        </Card>
      )}
    </TabPage>
  );
}
