import { router, useLocalSearchParams } from "expo-router";
import { UsersRound } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/api";
import { space, useColors } from "@/theme";
import { Button } from "@/ui/Button";
import { Header } from "@/ui/Header";
import { Loading } from "@/ui/List";
import { Notice } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

interface InviteInfo { group: { id: number; name: string; member_count: number }; already_member: boolean }

/** Opened from a group invite link (splitly://join/TOKEN, or pasted). Shows the group and asks before joining. */
export default function JoinGroup() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const c = useColors();
  const toast = useToast();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<InviteInfo>(`/invites/${encodeURIComponent(token)}/`).then(setInfo).catch((e) => setError(e instanceof Error ? e.message : "This invite link doesn't work."));
  }, [token]);

  const join = async () => {
    setBusy(true);
    try {
      const r = await api<{ group: number }>(`/invites/${encodeURIComponent(token)}/join/`, { method: "POST" });
      toast(`You joined "${info!.group.name}"`);
      router.replace(`/group/${r.group}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join.");
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="Group invite" close />
      <View style={{ padding: space.l, gap: space.l }}>
        {error ? (
          <>
            <Notice kind="error">{error}</Notice>
            <Text tone="muted">Ask someone in the group to send you the current link.</Text>
            <Button kind="secondary" title="Go home" onPress={() => router.replace("/")} />
          </>
        ) : !info ? <Loading /> : (
          <>
            <View style={{ alignItems: "center", gap: space.m, paddingVertical: space.l }}>
              <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.lineSoft, alignItems: "center", justifyContent: "center" }}>
                <UsersRound size={34} color={c.ink} />
              </View>
              <Text variant="title" style={{ textAlign: "center" }}>{info.already_member ? `You're in "${info.group.name}"` : `Join "${info.group.name}"?`}</Text>
              <Text tone="muted" style={{ textAlign: "center" }}>
                {info.group.member_count} {info.group.member_count === 1 ? "person is" : "people are"} in this group. Once you join, you can add and see its expenses.
              </Text>
            </View>
            {info.already_member ? (
              <Button title="You're already in it. Open the group" onPress={() => router.replace(`/group/${info.group.id}`)} />
            ) : (
              <>
                <Button title="Join group" onPress={join} loading={busy} />
                <Button kind="secondary" title="Not now" onPress={() => router.replace("/")} />
              </>
            )}
          </>
        )}
      </View>
    </View>
  );
}
