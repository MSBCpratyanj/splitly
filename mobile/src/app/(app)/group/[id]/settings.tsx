import { router, useLocalSearchParams } from "expo-router";
import { Copy, RefreshCw, Share2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Platform, ScrollView, Share, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/api";
import { useAuth } from "@/auth";
import { useApi } from "@/hooks";
import { GroupIcon } from "@/icons";
import { font, radius, space, useColors } from "@/theme";
import type { GroupDetail } from "@/types";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { confirm } from "@/ui/confirm";
import { Header } from "@/ui/Header";
import { Input } from "@/ui/Input";
import { Card, ErrorView, Loading, Row, SectionTitle } from "@/ui/List";
import { Notice } from "@/ui/Screen";
import { Segmented } from "@/ui/Segmented";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

const TYPES: { value: GroupDetail["group_type"]; label: string }[] = [
  { value: "trip", label: "Trip" }, { value: "home", label: "Home" }, { value: "couple", label: "Couple" }, { value: "other", label: "Other" },
];

let frontendUrl: string | null = null;
/** The website's address, for invite links that work whether or not the friend has the app. */
async function websiteUrl() {
  if (!frontendUrl) frontendUrl = (await api<{ frontend_url?: string }>("/auth/config/", { auth: false })).frontend_url ?? "";
  return frontendUrl;
}

/** Group settings: name and type, invite link, default split, members, leave, delete. */
export default function GroupSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { user: me } = useAuth();
  const toast = useToast();
  const { data: g, error, reload, setData } = useApi<GroupDetail>(`/groups/${id}/`);
  const [name, setName] = useState("");
  const [type, setType] = useState<GroupDetail["group_type"]>("trip");
  const [split, setSplit] = useState<GroupDetail["default_split_type"]>("equal");
  const [values, setValues] = useState<Record<number, string>>({});
  const [site, setSite] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [formFor, setFormFor] = useState<number | null>(null);

  // Fill the form once the group has loaded (not again after each save, so typing isn't overwritten).
  if (g && formFor !== g.id) {
    setFormFor(g.id);
    setName(g.name);
    setType(g.group_type);
    setSplit(g.default_split_type);
    setValues(Object.fromEntries(g.members.map((m) => [m.id, g.default_split[String(m.id)] ?? (g.default_split_type === "shares" ? "1" : "")])));
  }
  useEffect(() => {
    websiteUrl().then(setSite).catch(() => setSite(""));
  }, []);
  const link = g && site ? `${site}/join/${g.invite_token}` : "";

  if (error) return <View style={{ flex: 1, backgroundColor: c.paper }}><Header title="Group settings" /><ErrorView message={error} onRetry={reload} /></View>;
  if (!g) return <View style={{ flex: 1, backgroundColor: c.paper }}><Header title="Group settings" /><Loading /></View>;

  const owes = (uid: number) => g.balances.some((b) => b.user === uid);
  const everyoneSettled = g.balances.length === 0;
  const sum = Object.values(values).reduce((a, v) => a + Number(v || 0), 0);
  const splitInvalid = split === "percent" ? Math.abs(sum - 100) > 0.001 : split === "shares" ? sum <= 0 : false;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg("");
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  const saveName = () => run(async () => {
    setData(await api<GroupDetail>(`/groups/${g.id}/`, { method: "PATCH", body: { name: name.trim(), group_type: type } }));
    toast("Group saved");
  });
  const saveSplit = () => run(async () => {
    await api(`/groups/${g.id}/default-split/`, { method: "PUT",
      body: { split_type: split, values: split === "equal" ? [] : g.members.map((m) => ({ user: m.id, value: values[m.id] || "0" })) } });
    reload();
    toast("Default split saved");
  });
  const shareLink = async () => {
    if (!link) return;
    const message = `Join "${g.name}" on Splitly: ${link}`;
    if (Platform.OS === "web") {
      await navigator.clipboard?.writeText(link).catch(() => undefined);
      toast("Link copied");
    } else await Share.share({ message });
  };
  const resetLink = () => run(async () => {
    if (!(await confirm("Make a new link?", "The old link will stop working.", "New link", false))) return;
    const r = await api<{ invite_token: string }>(`/groups/${g.id}/reset-invite/`, { method: "POST" });
    setData({ ...g, invite_token: r.invite_token });
    toast("New link made. The old one no longer works.");
  });
  const removeMember = (uid: number, who: string) => run(async () => {
    if (!(await confirm(`Remove ${who}?`, `${who} will be taken out of "${g.name}".`, "Remove"))) return;
    await api(`/groups/${g.id}/remove-member/`, { method: "POST", body: { user: uid } });
    reload();
    toast(`${who} removed`);
  });
  const leave = () => run(async () => {
    if (!(await confirm(`Leave "${g.name}"?`, "You won't see its expenses any more.", "Leave"))) return;
    await api(`/groups/${g.id}/leave/`, { method: "POST" });
    router.dismissAll();
    router.replace("/groups");
    toast(`You left "${g.name}"`);
  });
  const del = () => run(async () => {
    if (!(await confirm(`Delete "${g.name}"?`, "This deletes the group and all its expenses for everyone. It can't be undone.", "Delete"))) return;
    await api(`/groups/${g.id}/`, { method: "DELETE" });
    router.dismissAll();
    router.replace("/groups");
    toast(`Deleted "${g.name}"`);
  });

  const valueInput = { width: 70, minHeight: 40, borderWidth: 1, borderColor: c.line, borderRadius: radius.s, textAlign: "right" as const, paddingHorizontal: 8, color: c.ink, fontFamily: font.body, backgroundColor: c.inputBg };
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="Group settings" />
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l, paddingBottom: insets.bottom + space.xxl }} keyboardShouldPersistTaps="handled">
        {msg ? <Notice kind="error">{msg}</Notice> : null}
        <Input label="Group name" value={name} onChangeText={setName} autoCapitalize="words" />
        <View style={{ gap: space.s }}>
          <Text variant="label" tone="muted">Type</Text>
          <Segmented options={TYPES} value={type} onChange={setType} />
        </View>
        <Button title="Save" onPress={saveName} loading={busy} disabled={!name.trim() || (name === g.name && type === g.group_type)}
                icon={<GroupIcon type={type} size={18} color={c.onSolid} />} />

        <SectionTitle>Invite link</SectionTitle>
        <Text variant="small" tone="muted">Anyone with this link can join after logging in. Share it only with people you trust.</Text>
        <Text selectable numberOfLines={2} style={{ padding: space.m, borderRadius: radius.s, backgroundColor: c.sheet, borderWidth: 0.5, borderColor: c.line }}>{link || "…"}</Text>
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 1 }}><Button small kind="secondary" title={Platform.OS === "web" ? "Copy link" : "Share link"} onPress={shareLink} disabled={!link}
                                            icon={Platform.OS === "web" ? <Copy size={16} color={c.ink} /> : <Share2 size={16} color={c.ink} />} /></View>
          <View style={{ flex: 1 }}><Button small kind="secondary" title="New link" onPress={resetLink} disabled={busy} icon={<RefreshCw size={16} color={c.ink} />} /></View>
        </View>

        <SectionTitle>Default split</SectionTitle>
        <Text variant="small" tone="muted">New expenses in this group start with this split. You can still change it on each expense.</Text>
        <Segmented value={split} onChange={(v) => { setSplit(v); if (v === "shares") setValues(Object.fromEntries(g.members.map((m) => [m.id, values[m.id] || "1"]))); }}
                   options={[{ value: "equal", label: "Equally" }, { value: "percent", label: "Percent" }, { value: "shares", label: "Shares" }]} />
        {split !== "equal" && (
          <Card>
            {g.members.map((m, i) => (
              <View key={m.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, minHeight: 54, borderTopWidth: i ? 0.5 : 0, borderTopColor: c.lineSoft }}>
                <Avatar id={m.id} name={m.name} url={m.avatar_url} size={30} />
                <Text style={{ flex: 1 }} numberOfLines={1}>{m.id === me!.id ? "You" : m.name}</Text>
                <TextInput value={values[m.id] ?? ""} onChangeText={(v) => setValues({ ...values, [m.id]: v.replace(",", ".") })} keyboardType="decimal-pad"
                           accessibilityLabel={`${m.id === me!.id ? "You" : m.name} ${split}`} style={valueInput} />
                <Text variant="small" tone="muted" style={{ width: 44 }}>{split === "percent" ? "%" : "shares"}</Text>
              </View>
            ))}
          </Card>
        )}
        {split === "percent" && splitInvalid && <Text variant="small" tone="error">Percentages add up to {+sum.toFixed(3)}%, not 100%.</Text>}
        <Button kind="secondary" title="Save default split" onPress={saveSplit} disabled={busy || splitInvalid} />

        <SectionTitle>Members</SectionTitle>
        <Card>
          {g.members.map((m, i) => (
            <Row key={m.id} first={i === 0} left={<Avatar id={m.id} name={m.name} url={m.avatar_url} />} title={m.id === me!.id ? "You" : m.name}
                 subtitle={m.email || (m.registered ? undefined : "invited")}
                 right={m.id === me!.id ? <View /> : owes(m.id) ? <Text variant="small" tone="muted">not settled</Text>
                   : <Button small kind="danger" title="Remove" accessibilityLabel={`Remove ${m.name}`} onPress={() => removeMember(m.id, m.name)} disabled={busy} />} />
          ))}
        </Card>
        <Text variant="small" tone="muted">People can only be removed, or leave, once they're settled up in this group.</Text>

        <SectionTitle>Leave or delete</SectionTitle>
        <Button kind="danger" title="Leave group" onPress={leave} disabled={busy || owes(me!.id) || g.members.length <= 1} />
        {owes(me!.id) && <Text variant="small" tone="muted">Settle up first to leave.</Text>}
        <Button kind="danger" title="Delete group" onPress={del} disabled={busy || !everyoneSettled} />
        {!everyoneSettled && <Text variant="small" tone="muted">The group can be deleted once everyone is settled up.</Text>}
      </ScrollView>
    </View>
  );
}
