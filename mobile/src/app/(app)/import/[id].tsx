import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { TriangleAlert } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/api";
import { CATEGORY_TREE, categoryLabel } from "@/categories";
import { CategoryIcon } from "@/icons";
import { formatMoney } from "@/money";
import { font, radius, space, useColors } from "@/theme";
import { INCOME_CATEGORIES, type ImportedRow, type StatementImport } from "@/types";
import { Button } from "@/ui/Button";
import { confirm } from "@/ui/confirm";
import { Choice, PickerField } from "@/ui/Fields";
import { Header } from "@/ui/Header";
import { Card, ErrorView, Loading, Row, SectionTitle } from "@/ui/List";
import { Notice } from "@/ui/Screen";
import { Segmented } from "@/ui/Segmented";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

type Action = "personal" | "income" | "skip";
type RowChoice = { action: Action; category: string; description: string };
const day = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Review every line of an imported statement: personal, split with friends, income, or skip. Then add them all at once. */
export default function ReviewImport() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [st, setSt] = useState<StatementImport | null>(null);
  const [choices, setChoices] = useState<Record<number, RowChoice>>({});
  const [catFor, setCatFor] = useState<ImportedRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const s = await api<StatementImport>(`/imports/${id}/`);
      setSt(s);
      setChoices((prev) => {
        const next = { ...prev };
        for (const r of s.rows ?? []) {
          if (r.status !== "pending" || next[r.id]) continue;
          // Likely duplicates start as "skip"; everything else as the obvious choice.
          next[r.id] = { action: r.duplicate_of ? "skip" : r.direction === "debit" ? "personal" : "income", category: r.suggested_category, description: r.merchant };
        }
        return next;
      });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load this statement.");
    }
  }, [id]);
  // Reload when coming back from "Split with…" so the split row moves to Done.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const pending = useMemo(() => (st?.rows ?? []).filter((r) => r.status === "pending"), [st]);
  const done = useMemo(() => (st?.rows ?? []).filter((r) => r.status !== "pending"), [st]);
  const toAdd = pending.filter((r) => choices[r.id] && choices[r.id].action !== "skip").length;
  const set = (rowId: number, patch: Partial<RowChoice>) => setChoices({ ...choices, [rowId]: { ...choices[rowId], ...patch } });

  const apply = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await api<{ added: Record<string, number> }>(`/imports/${id}/apply/`, {
        method: "POST", body: { rows: pending.map((row) => ({ id: row.id, ...choices[row.id] })) },
      });
      const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
      toast(`Added ${n(r.added.personal ?? 0, "expense", "expenses")} and ${n(r.added.income ?? 0, "income entry", "income entries")}`);
      router.replace("/money");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add.");
      setBusy(false);
    }
  };
  const discard = async () => {
    if (!(await confirm("Discard this statement?", "Lines you already added stay in Money.", "Discard"))) return;
    try {
      await api(`/imports/${id}/`, { method: "DELETE" });
      router.replace("/import");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not discard.");
    }
  };
  const split = (r: ImportedRow) => {
    const ch = choices[r.id];
    const q = new URLSearchParams({
      desc: ch?.description || r.merchant, cost: r.amount, cur: st!.currency, date: r.date, cat: ch?.category || r.suggested_category,
      notes: `From ${st!.filename}: ${r.description}`.slice(0, 300), linkRow: String(r.id),
    });
    router.push(`/expense/new?${q.toString()}`);
  };

  if (error && !st) return <View style={{ flex: 1, backgroundColor: c.paper }}><Header title="Review" /><ErrorView message={error} onRetry={load} /></View>;
  if (!st) return <View style={{ flex: 1, backgroundColor: c.paper }}><Header title="Review" /><Loading /></View>;
  const descInput = { minHeight: 42, borderWidth: 1, borderColor: c.line, borderRadius: radius.s, paddingHorizontal: 10, color: c.ink, fontFamily: font.bodyBold, backgroundColor: c.inputBg };

  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title={`Review ${st.filename}`} right={<Button kind="link" small title="Discard" onPress={discard} />} />
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.m, paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled">
        <Text tone="muted">
          {pending.length} to review, {done.length} done{st.skipped_lines ? `. ${st.skipped_lines} lines without a transaction were ignored.` : "."}
        </Text>
        {error ? <Notice kind="error">{error}</Notice> : null}
        {pending.map((r) => {
          const ch = choices[r.id];
          if (!ch) return null;
          const debit = r.direction === "debit";
          const skip = ch.action === "skip";
          const actions: { value: Action | "split"; label: string }[] = debit
            ? [{ value: "personal", label: "Personal" }, { value: "split", label: "Split with…" }, { value: "skip", label: "Skip" }]
            : [{ value: "income", label: "Income" }, { value: "skip", label: "Skip" }];
          return (
            <View key={r.id} style={{ gap: space.s, padding: space.m, borderRadius: radius.m, backgroundColor: c.sheet, borderWidth: 0.5, borderColor: c.line, opacity: skip ? 0.6 : 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.s }}>
                <Text variant="small" tone="muted" style={{ width: 48 }}>{day(r.date)}</Text>
                <View style={{ flex: 1 }}>
                  <TextInput value={ch.description} onChangeText={(v) => set(r.id, { description: v })} editable={!skip} accessibilityLabel={`Name for ${r.merchant}`} style={descInput} />
                </View>
                <Text tone={debit ? "error" : "good"} style={{ fontFamily: font.displayMedium, fontVariant: ["tabular-nums"] }}>
                  {debit ? "-" : "+"}{formatMoney(r.amount, st.currency)}
                </Text>
              </View>
              <Text variant="small" tone="muted" numberOfLines={2}>{r.description}</Text>
              {r.duplicate_of && (
                <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                  <TriangleAlert size={14} color={c.marigold} />
                  <Text variant="small" style={{ flex: 1 }}>Possible duplicate: {r.duplicate_of}</Text>
                </View>
              )}
              <Segmented options={actions} value={ch.action} onChange={(a) => (a === "split" ? split(r) : set(r.id, { action: a }))} />
              {!skip && (
                <PickerField label="Category" spoken={debit ? categoryLabel(ch.category) : INCOME_CATEGORIES[ch.category] ?? ch.category} onPress={() => setCatFor(r)}
                             value={debit ? (
                               <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}><CategoryIcon category={ch.category} size={17} /><Text numberOfLines={1} style={{ flex: 1 }}>{categoryLabel(ch.category)}</Text></View>
                             ) : INCOME_CATEGORIES[ch.category] ?? ch.category} />
              )}
            </View>
          );
        })}
        {pending.length === 0 && <Notice kind="good">Everything in this statement is done.</Notice>}

        {done.length > 0 && (
          <>
            <SectionTitle>Done</SectionTitle>
            <Card>
              {done.map((r, i) => (
                <Row key={r.id} first={i === 0} title={r.merchant}
                     subtitle={`${day(r.date)}, ${r.status === "personal" ? `personal, ${categoryLabel(r.suggested_category)}` : r.status === "shared" ? "split with others" : r.status === "income" ? "income" : "skipped"}`}
                     right={<Text style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(r.amount, st.currency)}</Text>} />
              ))}
            </Card>
          </>
        )}
      </ScrollView>
      <View style={{ padding: space.l, paddingBottom: insets.bottom + space.m, borderTopWidth: 0.5, borderTopColor: c.line }}>
        {pending.length === 0
          ? <Button title="Back to Money" onPress={() => router.replace("/money")} />
          : <Button title={toAdd ? `Add ${toAdd} ${toAdd === 1 ? "item" : "items"}` : "Mark all skipped"} onPress={apply} loading={busy} />}
      </View>

      <Sheet visible={!!catFor} title="Category" onClose={() => setCatFor(null)}>
        {catFor && (catFor.direction === "debit"
          ? Object.entries(CATEGORY_TREE).map(([k, cat]) => (
            <View key={k}>
              <Choice label={cat.label} left={<CategoryIcon category={k} />} selected={choices[catFor.id]?.category === k} onPress={() => { set(catFor.id, { category: k }); setCatFor(null); }} />
              {Object.entries(cat.children).map(([ck, cl]) => (
                <View key={ck} style={{ paddingLeft: 36 }}>
                  <Choice label={cl} selected={choices[catFor.id]?.category === `${k}/${ck}`} onPress={() => { set(catFor.id, { category: `${k}/${ck}` }); setCatFor(null); }} />
                </View>
              ))}
            </View>
          ))
          : Object.entries(INCOME_CATEGORIES).map(([k, l]) => (
            <Choice key={k} label={l} selected={choices[catFor.id]?.category === k} onPress={() => { set(catFor.id, { category: k }); setCatFor(null); }} />
          )))}
      </Sheet>
    </View>
  );
}
