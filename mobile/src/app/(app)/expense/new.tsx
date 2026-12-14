import { useLocalSearchParams } from "expo-router";
import { goBack } from "@/nav";
import { CircleCheck, Circle } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { api } from "@/api";
import { useAuth } from "@/auth";
import { CATEGORY_TREE, categoryLabel } from "@/categories";
import { CategoryIcon, GroupIcon } from "@/icons";
import { centsToString, formatMoney, previewSplit } from "@/money";
import { font, radius, space, useColors } from "@/theme";
import { CURRENCIES, type Expense, type Friend, type Group, type GroupDetail, type SplitType, type User } from "@/types";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Choice, DateField, PickerField, todayISO } from "@/ui/Fields";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Card, Loading, Row } from "@/ui/List";
import { Notice } from "@/ui/Screen";
import { Segmented } from "@/ui/Segmented";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";
import { Header } from "@/ui/Header";

const SPLITS: { value: Exclude<SplitType, "itemized">; label: string; hint: string; unit: string }[] = [
  { value: "equal", label: "Equally", hint: "Everyone ticked pays the same.", unit: "" },
  { value: "exact", label: "Exact", hint: "Type what each person owes.", unit: "" },
  { value: "percent", label: "Percent", hint: "Must add up to 100%.", unit: "%" },
  { value: "shares", label: "Shares", hint: "Type each person's shares, e.g. 2 for you and 1 each for the others.", unit: "" },
  { value: "adjustment", label: "Adjust", hint: "Extra per person; the rest is split equally.", unit: "+" },
];

/** Add an expense to a group (?group=) or with a friend (?friend=). With neither, first ask who it's with. */
export default function NewExpense() {
  const params = useLocalSearchParams<{ group?: string; friend?: string }>();
  const [target, setTarget] = useState<{ group?: string; friend?: string }>({ group: params.group, friend: params.friend });
  if (!target.group && !target.friend) return <PickTarget onPick={setTarget} />;
  return <ExpenseForm groupId={target.group} friendId={target.friend} />;
}

function PickTarget({ onPick }: { onPick: (t: { group?: string; friend?: string }) => void }) {
  const c = useColors();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [friends, setFriends] = useState<Friend[] | null>(null);
  useEffect(() => {
    api<Group[]>("/groups/").then(setGroups).catch(() => setGroups([]));
    api<Friend[]>("/friends/").then(setFriends).catch(() => setFriends([]));
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="Add an expense with…" close />
      {!groups || !friends ? <Loading /> : (
        <View style={{ padding: space.l, gap: space.l }}>
          {groups.length > 0 && <Text variant="label" tone="muted">Groups</Text>}
          {groups.length > 0 && <Card>{groups.map((g, i) => (
            <Row key={g.id} first={i === 0} title={g.name} subtitle={`${g.members.length} people`} onPress={() => onPick({ group: String(g.id) })}
                 left={<View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.lineSoft, alignItems: "center", justifyContent: "center" }}><GroupIcon type={g.group_type} /></View>} />
          ))}</Card>}
          {friends.length > 0 && <Text variant="label" tone="muted">Friends</Text>}
          {friends.length > 0 && <Card>{friends.map((f, i) => (
            <Row key={f.id} first={i === 0} title={f.name} onPress={() => onPick({ friend: String(f.id) })} left={<Avatar id={f.id} name={f.name} url={f.avatar_url} />} />
          ))}</Card>}
          {groups.length === 0 && friends.length === 0 && <Text tone="muted">Add a group or a friend first.</Text>}
        </View>
      )}
    </View>
  );
}

function ExpenseForm({ groupId, friendId }: { groupId?: string; friendId?: string }) {
  const c = useColors();
  const { user: me } = useAuth();
  const toast = useToast();
  const [people, setPeople] = useState<User[] | null>(null);
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [loadError, setLoadError] = useState("");

  const [description, setDescription] = useState("");
  const [cost, setCost] = useState("");
  const [currency, setCurrency] = useState(me!.default_currency || "INR");
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState("general");
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [suggested, setSuggested] = useState(false);
  const [notes, setNotes] = useState("");
  const [splitType, setSplitType] = useState<Exclude<SplitType, "itemized">>("equal");
  const [included, setIncluded] = useState<Set<number>>(new Set());
  const [values, setValues] = useState<Record<number, string>>({});
  const [payer, setPayer] = useState<number | "multiple">(me!.id);
  const [payerAmounts, setPayerAmounts] = useState<Record<number, string>>({});
  const [sheet, setSheet] = useState<null | "category" | "currency" | "payer">(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Who can be in this expense: the group's members, or you and the friend.
  useEffect(() => {
    (async () => {
      try {
        let list: User[];
        if (groupId) {
          const g = await api<GroupDetail>(`/groups/${groupId}/`);
          setGroup(g);
          list = g.members;
          if (g.default_split_type !== "equal") {
            setSplitType(g.default_split_type);
            setValues(Object.fromEntries(Object.entries(g.default_split).map(([id, v]) => [Number(id), v ?? ""])));
          }
        } else {
          const f = await api<Friend>(`/friends/${friendId}/`);
          list = [me!, f];
        }
        setPeople(list);
        setIncluded(new Set(list.map((p) => p.id)));
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : "Could not load.");
      }
    })();
  }, [groupId, friendId, me]);

  // Smart category: until a category is picked by hand, guess one from the description.
  useEffect(() => {
    if (categoryTouched || description.trim().length < 3) return;
    const t = setTimeout(() => {
      api<{ category: string | null }>(`/categories/suggest/?q=${encodeURIComponent(description.trim())}`)
        .then((r) => { if (r.category) { setCategory(r.category); setSuggested(true); } })
        .catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [description, categoryTouched]);

  const preview = useMemo(() => {
    const m = new Map<number, string>();
    for (const id of included) m.set(id, values[id] ?? "");
    return previewSplit(splitType, cost, m);
  }, [splitType, cost, included, values]);
  const costCents = Math.round(Number(cost || 0) * 100);
  const payerTotal = Object.values(payerAmounts).reduce((a, v) => a + Math.round(Number(v || 0) * 100), 0);
  const payerError = payer === "multiple" && payerTotal !== costCents ? `Paid amounts add up to ${centsToString(payerTotal)}, not ${centsToString(costCents)}.` : "";
  const name = (p: User) => (p.id === me!.id ? "You" : p.name);

  const save = async () => {
    if (!description.trim()) return setError("What was it for? Add a short description.");
    if (costCents <= 0) return setError("Enter the amount.");
    if (preview.error) return setError(preview.error);
    if (payerError) return setError(payerError);
    setBusy(true);
    setError("");
    const body: Record<string, unknown> = {
      group: groupId ? Number(groupId) : null, description: description.trim(), cost, currency, date, category, notes, split_type: splitType,
      splits: [...included].map((id) => ({ user: id, value: splitType === "equal" ? null : values[id] || "0" })),
    };
    if (payer === "multiple") body.payers = Object.entries(payerAmounts).filter(([, v]) => Number(v) > 0).map(([id, v]) => ({ user: Number(id), amount: v }));
    else body.paid_by = payer;
    try {
      const saved = await api<Expense>("/expenses/", { method: "POST", body });
      toast(`Added "${saved.description}"`);
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
      setBusy(false);
    }
  };

  const title = group ? `Add to ${group.name}` : "Add an expense";
  if (loadError) return <FormScreen title={title} footer={<Button kind="secondary" title="Close" onPress={() => goBack()} />}><Notice kind="error">{loadError}</Notice></FormScreen>;
  if (!people) return <FormScreen title={title} footer={<View />}><Loading /></FormScreen>;

  const unit = SPLITS.find((s) => s.value === splitType)!.unit;
  return (
    <FormScreen title={title} footer={<Button title="Add expense" onPress={save} loading={busy} />}>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="What was it for?" value={description} onChangeText={setDescription} autoCapitalize="sentences" placeholder="Dinner at the beach" />
      <View style={{ flexDirection: "row", gap: space.m, alignItems: "flex-end" }}>
        <View style={{ width: 110 }}><PickerField label="Currency" value={currency} onPress={() => setSheet("currency")} /></View>
        <View style={{ flex: 1 }}><Input label="Amount" value={cost} onChangeText={(v) => setCost(v.replace(",", "."))} keyboardType="decimal-pad" placeholder="0.00"
                                          style={{ fontFamily: font.display, fontSize: 22 }} /></View>
      </View>
      <View style={{ flexDirection: "row", gap: space.m }}>
        <DateField value={date} onChange={setDate} />
        <PickerField label={suggested ? "Category (suggested)" : "Category"} spoken={categoryLabel(category)} onPress={() => setSheet("category")}
                     value={<View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}><CategoryIcon category={category} size={18} /><Text numberOfLines={1} style={{ flex: 1 }}>{categoryLabel(category)}</Text></View>} />
      </View>
      <PickerField label="Paid by" value={payer === "multiple" ? "Several people" : name(people.find((p) => p.id === payer) ?? me!)} onPress={() => setSheet("payer")} />
      {payerError ? <Text variant="small" tone="error">{payerError}</Text> : null}

      <View style={{ gap: space.s }}>
        <Text variant="label" tone="muted">Split</Text>
        <Segmented scroll options={SPLITS.map(({ value, label }) => ({ value, label }))} value={splitType} onChange={setSplitType} />
        <Text variant="small" tone="muted">{SPLITS.find((s) => s.value === splitType)!.hint}</Text>
        <Card>
          {people.map((p, i) => {
            const on = included.has(p.id);
            const owed = preview.owed.get(p.id);
            return (
              <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, minHeight: 58,
                                         borderTopWidth: i === 0 ? 0 : 0.5, borderTopColor: c.lineSoft, opacity: on ? 1 : 0.55 }}>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`Include ${name(p)}`} hitSlop={6}
                           onPress={() => { const n = new Set(included); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); setIncluded(n); }}
                           style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, paddingVertical: 8 }}>
                  {on ? <CircleCheck size={22} color={c.ink} /> : <Circle size={22} color={c.muted} />}
                  <Avatar id={p.id} name={p.name} url={p.avatar_url} size={30} />
                  <Text numberOfLines={1} style={{ flex: 1 }}>{name(p)}</Text>
                </Pressable>
                {splitType !== "equal" && on && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <TextInput value={values[p.id] ?? ""} onChangeText={(v) => setValues({ ...values, [p.id]: v.replace(",", ".") })} keyboardType="decimal-pad"
                               placeholder="0" placeholderTextColor={c.muted} accessibilityLabel={`${name(p)} ${unit || "amount"}`}
                               style={{ width: 62, minHeight: 38, borderWidth: 1, borderColor: c.line, borderRadius: radius.s, textAlign: "right", paddingHorizontal: 8, color: c.ink, fontFamily: font.body, backgroundColor: c.inputBg }} />
                    {unit ? <Text variant="small" tone="muted">{unit}</Text> : null}
                  </View>
                )}
                <Text style={{ minWidth: 72, textAlign: "right", fontFamily: font.displayMedium, fontVariant: ["tabular-nums"] }}>
                  {on && owed !== undefined ? formatMoney(owed / 100, currency) : "-"}
                </Text>
              </View>
            );
          })}
        </Card>
        {preview.error && cost ? <Text variant="small" tone="error">{preview.error}</Text> : null}
      </View>
      <Input label="Notes (optional)" value={notes} onChangeText={setNotes} multiline autoCapitalize="sentences" style={{ minHeight: 70, textAlignVertical: "top" }} />

      <Sheet visible={sheet === "currency"} title="Currency" onClose={() => setSheet(null)}>
        {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((cur) => (
          <Choice key={cur} label={cur} selected={cur === currency} onPress={() => { setCurrency(cur); setSheet(null); }} />
        ))}
      </Sheet>
      <Sheet visible={sheet === "category"} title="Category" onClose={() => setSheet(null)}>
        {Object.entries(CATEGORY_TREE).map(([k, cat]) => (
          <View key={k}>
            <Choice label={cat.label} selected={category === k} left={<CategoryIcon category={k} />}
                    onPress={() => { setCategory(k); setCategoryTouched(true); setSuggested(false); setSheet(null); }} />
            {Object.entries(cat.children).map(([ck, cl]) => (
              <View key={ck} style={{ paddingLeft: 36 }}>
                <Choice label={cl} selected={category === `${k}/${ck}`} onPress={() => { setCategory(`${k}/${ck}`); setCategoryTouched(true); setSuggested(false); setSheet(null); }} />
              </View>
            ))}
          </View>
        ))}
      </Sheet>
      <Sheet visible={sheet === "payer"} title="Who paid?" onClose={() => setSheet(null)}>
        {people.map((p) => (
          <Choice key={p.id} label={name(p)} selected={payer === p.id} left={<Avatar id={p.id} name={p.name} url={p.avatar_url} size={30} />}
                  onPress={() => { setPayer(p.id); setSheet(null); }} />
        ))}
        <Choice label="Several people" detail="Enter how much each person paid" selected={payer === "multiple"} onPress={() => setPayer("multiple")} />
        {payer === "multiple" && people.map((p) => (
          <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 12 }}>
            <Text style={{ flex: 1 }}>{name(p)}</Text>
            <TextInput value={payerAmounts[p.id] ?? ""} onChangeText={(v) => setPayerAmounts({ ...payerAmounts, [p.id]: v.replace(",", ".") })}
                       keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={c.muted} accessibilityLabel={`${name(p)} paid`}
                       style={{ width: 110, minHeight: 44, borderWidth: 1, borderColor: c.line, borderRadius: radius.s, textAlign: "right", paddingHorizontal: 10, color: c.ink, fontFamily: font.body, backgroundColor: c.inputBg }} />
          </View>
        ))}
        {payerError ? <Text variant="small" tone="error">{payerError}</Text> : null}
      </Sheet>
    </FormScreen>
  );
}
