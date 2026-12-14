import { router, useLocalSearchParams } from "expo-router";
import { goBack } from "@/nav";
import { Copy, Pencil, Send, Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/api";
import { useAuth } from "@/auth";
import { categoryLabel } from "@/categories";
import { useApi } from "@/hooks";
import { CategoryIcon } from "@/icons";
import { formatMoney } from "@/money";
import { font, radius, space, useColors } from "@/theme";
import type { Comment, Expense } from "@/types";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Header } from "@/ui/Header";
import { Card, ErrorView, Loading, Row, SectionTitle } from "@/ui/List";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";
import { timeAgo } from "@/ui/ActivityList";
import { ReceiptSection } from "@/ui/Receipt";

interface Revision { id: number; action: "created" | "updated" | "deleted" | "restored"; user: string; changes: { field: string; old: string; new: string }[]; created_at: string }

export default function ExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { user: me } = useAuth();
  const toast = useToast();
  const { data: e, error, refreshing, refresh, reload, setData } = useApi<Expense>(`/expenses/${id}/`);
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState("");
  const [history, setHistory] = useState<Revision[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Comment[]>(`/expenses/${id}/comments/`).then(setComments).catch(() => undefined);
  }, [id]);

  // Delete straight away (no "are you sure?") and offer Undo for a few seconds, like the website.
  const remove = async () => {
    if (!e) return;
    setBusy(true);
    try {
      await api(`/expenses/${e.id}/`, { method: "DELETE" });
      goBack();
      toast(e.is_payment ? "Payment deleted" : `Deleted "${e.description}"`, {
        label: "Undo",
        run: () => api(`/expenses/${e.id}/restore/`, { method: "POST" }).then(() => toast("Restored")).catch((err) => toast(err.message)),
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not delete.");
      setBusy(false);
    }
  };
  const restore = async () => {
    try {
      setData(await api<Expense>(`/expenses/${id}/restore/`, { method: "POST" }));
      toast("Restored");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not restore.");
    }
  };
  const post = async () => {
    if (!text.trim()) return;
    try {
      const cm = await api<Comment>(`/expenses/${id}/comments/`, { method: "POST", body: { text: text.trim() } });
      setComments([...comments, cm]);
      setText("");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not post.");
    }
  };

  const verb = { created: "added this", updated: "changed", deleted: "deleted this", restored: "restored this" };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.paper }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Header title={e ? (e.is_payment ? "Payment" : e.description) : "Expense"} right={e && !e.deleted_at ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Delete" onPress={remove} disabled={busy} hitSlop={8}
                   style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Trash2 size={21} color={c.raspberry} />
        </Pressable>
      ) : null} />
      {error ? <ErrorView message={error} onRetry={reload} /> : !e ? <Loading /> : (
        <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l, paddingBottom: space.xxl }}
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.ink} />} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: "row", gap: space.m, alignItems: "center" }}>
            <View style={{ width: 56, height: 56, borderRadius: radius.m, backgroundColor: e.is_payment ? c.jadeSoft : c.lineSoft, alignItems: "center", justifyContent: "center" }}>
              <CategoryIcon category={e.category} payment={e.is_payment} size={28} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="title" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(e.cost, e.currency)}</Text>
              <Text variant="small" tone="muted">
                {new Date(e.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
                {e.group_name ? `, ${e.group_name}` : ""}. {e.is_payment ? "Payment" : categoryLabel(e.category)}
              </Text>
              <Text variant="small" tone="muted">Added by {e.created_by.id === me!.id ? "you" : e.created_by.name}</Text>
            </View>
          </View>
          {e.deleted_at && (
            <View style={{ gap: 8 }}>
              <Text tone="error">Deleted on {new Date(e.deleted_at).toLocaleDateString("en-IN")}</Text>
              <Button kind="secondary" title="Restore" onPress={restore} />
            </View>
          )}

          <Card>
            {e.shares.map((s, i) => {
              const net = Number(s.paid_share) - Number(s.owed_share);
              return (
                <Row key={s.user.id} first={i === 0} left={<Avatar id={s.user.id} name={s.user.name} url={s.user.avatar_url} size={34} />}
                     title={s.user.id === me!.id ? "You" : s.user.name}
                     subtitle={`Paid ${formatMoney(s.paid_share, e.currency)}, owes ${formatMoney(s.owed_share, e.currency)}`}
                     right={<Text tone={net > 0 ? "good" : net < 0 ? "error" : "muted"} style={{ fontFamily: font.display, fontVariant: ["tabular-nums"] }}>
                       {net > 0 ? "+" : net < 0 ? "-" : ""}{formatMoney(Math.abs(net), e.currency)}
                     </Text>} />
              );
            })}
          </Card>
          {!e.deleted_at && !e.is_payment && (
            <View style={{ flexDirection: "row", gap: space.s }}>
              <View style={{ flex: 1 }}><Button kind="secondary" small title="Edit" icon={<Pencil size={16} color={c.ink} />} onPress={() => router.push(`/expense/new?edit=${e.id}`)} /></View>
              <View style={{ flex: 1 }}><Button kind="secondary" small title="Duplicate" icon={<Copy size={16} color={c.ink} />} onPress={() => router.push(`/expense/new?copy=${e.id}`)} /></View>
            </View>
          )}
          {e.is_payment && !e.deleted_at && (
            <Button kind="secondary" small title="Edit payment" icon={<Pencil size={16} color={c.ink} />} onPress={() => router.push(`/settle?edit=${e.id}`)} />
          )}
          {e.repeat_interval !== "never" && e.next_repeat_date && (
            <Text variant="small" tone="muted">Repeats {e.repeat_interval}. Next copy on {new Date(e.next_repeat_date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })}.</Text>
          )}
          {e.items.length > 0 && (
            <Card>
              {e.items.map((it, i) => (
                <Row key={i} first={i === 0} title={it.name} subtitle={e.shares.filter((s) => it.users.includes(s.user.id)).map((s) => (s.user.id === me!.id ? "You" : s.user.name)).join(", ")}
                     right={<Text style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(it.price, e.currency)}</Text>} />
              ))}
            </Card>
          )}
          {e.notes ? <View style={{ backgroundColor: c.sheet, borderRadius: radius.m, padding: space.m }}><Text>{e.notes}</Text></View> : null}

          {!e.is_payment && !e.deleted_at && (
            <>
              <SectionTitle>Receipt</SectionTitle>
              <ReceiptSection expense={e} onChange={setData} toast={toast} />
            </>
          )}
          {e.tags.length > 0 && <Text variant="small" tone="muted">Tags: {e.tags.map((t) => `#${t}`).join(" ")}</Text>}

          <SectionTitle>Comments</SectionTitle>
          {comments.length === 0 && <Text variant="small" tone="muted">No comments yet.</Text>}
          {comments.map((cm) => (
            <View key={cm.id} style={{ flexDirection: "row", gap: 10 }}>
              <Avatar id={cm.user.id} name={cm.user.name} url={cm.user.avatar_url} size={30} />
              <View style={{ flex: 1 }}>
                <Text variant="small"><Text variant="label">{cm.user.id === me!.id ? "You" : cm.user.name}</Text>  <Text variant="small" tone="muted">{timeAgo(cm.created_at)}</Text></Text>
                <Text>{cm.text}</Text>
              </View>
            </View>
          ))}
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <TextInput value={text} onChangeText={setText} placeholder="Add a comment" placeholderTextColor={c.muted} accessibilityLabel="Add a comment"
                       onSubmitEditing={post} returnKeyType="send"
                       style={{ flex: 1, minHeight: 46, borderWidth: 1, borderColor: c.line, borderRadius: radius.s, paddingHorizontal: 12, color: c.ink, fontFamily: font.body, backgroundColor: c.inputBg }} />
            <Pressable accessibilityRole="button" accessibilityLabel="Post comment" onPress={post} disabled={!text.trim()}
                       style={{ width: 46, height: 46, borderRadius: radius.s, backgroundColor: c.solid, alignItems: "center", justifyContent: "center", opacity: text.trim() ? 1 : 0.4 }}>
              <Send size={18} color={c.onSolid} />
            </Pressable>
          </View>

          {history === null ? (
            <Button kind="link" title="Show history" onPress={() => api<Revision[]>(`/expenses/${id}/history/`).then(setHistory).catch(() => setHistory([]))} />
          ) : (
            <View style={{ gap: 10, borderLeftWidth: 2, borderLeftColor: c.line, paddingLeft: 12 }}>
              {history.length === 0 && <Text variant="small" tone="muted">No history recorded.</Text>}
              {history.map((r) => (
                <View key={r.id}>
                  <Text variant="small"><Text variant="label">{r.user}</Text> {verb[r.action]}  <Text variant="small" tone="muted">{timeAgo(r.created_at)}</Text></Text>
                  {r.changes.map((ch) => <Text key={ch.field} variant="small" tone="muted">{ch.field}: from {ch.old || "(empty)"} to {ch.new || "(empty)"}</Text>)}
                </View>
              ))}
            </View>
          )}
          <View style={{ height: insets.bottom }} />
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
