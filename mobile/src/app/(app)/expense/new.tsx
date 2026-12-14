import { useLocalSearchParams } from "expo-router";
import { goBack } from "@/nav";
import { CircleCheck, Circle, Paperclip, Plus, Repeat, X } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { api, apiUpload, type PickedFile } from "@/api";
import { useAuth } from "@/auth";
import { CATEGORY_TREE, categoryLabel } from "@/categories";
import { CategoryIcon, GroupIcon } from "@/icons";
import { centsToString, formatMoney, previewItemized, previewSplit } from "@/money";
import { font, radius, space, useColors } from "@/theme";
import { CURRENCIES, type Expense, type Friend, type Group, type GroupDetail, type Item, type RepeatInterval, type SplitType, type User } from "@/types";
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
import { PhotoButtons } from "@/ui/Receipt";

const SPLITS: { value: SplitType; label: string; hint: string; unit: string }[] = [
  { value: "equal", label: "Equally", hint: "Everyone ticked pays the same.", unit: "" },
  { value: "exact", label: "Exact", hint: "Type what each person owes.", unit: "" },
  { value: "percent", label: "Percent", hint: "Must add up to 100%.", unit: "%" },
  { value: "shares", label: "Shares", hint: "Type each person's shares, e.g. 2 for you and 1 each for the others.", unit: "" },
  { value: "adjustment", label: "Adjust", hint: "Extra per person; the rest is split equally.", unit: "+" },
  { value: "itemized", label: "Itemized", hint: "List the items and who had each. Tax, tip or discount is shared in proportion.", unit: "" },
];
const REPEATS: { value: RepeatInterval; label: string }[] = [
  { value: "never", label: "Never" }, { value: "weekly", label: "Every week" }, { value: "monthly", label: "Every month" }, { value: "yearly", label: "Every year" },
];
const REMINDERS = [{ v: 0, l: "No reminder" }, { v: 1, l: "1 day before" }, { v: 2, l: "2 days before" }, { v: 3, l: "3 days before" }, { v: 5, l: "5 days before" }, { v: 7, l: "A week before" }];

/** Pre-filled fields, e.g. "Split with…" on an imported bank line (linkRow: that line, linked to the new expense after saving). */
type Prefill = { desc?: string; cost?: string; cur?: string; date?: string; cat?: string; notes?: string; linkRow?: string };

/**
 * One form for every way of adding or changing an expense:
 * ?group= or ?friend= (new), ?edit=ID (change), ?copy=ID (duplicate, dated today), ?personal=1 (a private spend, Splitly Money).
 * With none of these, first ask who it's with.
 */
export default function NewExpense() {
  const params = useLocalSearchParams<{ group?: string; friend?: string; edit?: string; copy?: string; personal?: string } & Prefill>();
  const [target, setTarget] = useState<{ group?: string; friend?: string }>({ group: params.group, friend: params.friend });
  if (!target.group && !target.friend && !params.edit && !params.copy && !params.personal) return <PickTarget onPick={setTarget} />;
  const prefill: Prefill | undefined = params.desc ? { desc: params.desc, cost: params.cost, cur: params.cur, date: params.date, cat: params.cat, notes: params.notes, linkRow: params.linkRow } : undefined;
  return <ExpenseForm groupId={target.group} friendId={target.friend} editId={params.edit} copyId={params.copy} personalNew={params.personal === "1"} prefill={prefill} />;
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

function ExpenseForm({ groupId: groupParam, friendId, editId, copyId, personalNew, prefill }: { groupId?: string; friendId?: string; editId?: string; copyId?: string; personalNew?: boolean; prefill?: Prefill }) {
  const c = useColors();
  const { user: me } = useAuth();
  const toast = useToast();
  const [people, setPeople] = useState<User[] | null>(null);
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [existing, setExisting] = useState<Expense | null>(null);
  const [personal, setPersonal] = useState(!!personalNew);
  const [groupId, setGroupId] = useState(groupParam);
  const [loadError, setLoadError] = useState("");

  const [description, setDescription] = useState(prefill?.desc ?? "");
  const [cost, setCost] = useState(prefill?.cost ? String(Number(prefill.cost)) : "");
  const [currency, setCurrency] = useState(prefill?.cur || me!.default_currency || "INR");
  const [date, setDate] = useState(prefill?.date || todayISO());
  const [category, setCategory] = useState(prefill?.cat || "general");
  const [categoryTouched, setCategoryTouched] = useState(!!prefill?.cat);
  const [suggested, setSuggested] = useState(false);
  const [notes, setNotes] = useState(prefill?.notes ?? "");
  const [tagText, setTagText] = useState("");
  const [repeat, setRepeat] = useState<RepeatInterval>("never");
  const [reminderDays, setReminderDays] = useState(3);
  const [splitType, setSplitType] = useState<SplitType>("equal");
  const [included, setIncluded] = useState<Set<number>>(new Set());
  const [values, setValues] = useState<Record<number, string>>({});
  const [items, setItems] = useState<Item[]>([]);
  const [payer, setPayer] = useState<number | "multiple">(me!.id);
  const [payerAmounts, setPayerAmounts] = useState<Record<number, string>>({});
  const [receipt, setReceipt] = useState<PickedFile | null>(null);
  const [sheet, setSheet] = useState<null | "category" | "currency" | "payer" | "repeat" | "reminder">(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Load who can be in this expense (group members, or you and the friend) and, when editing or duplicating, the expense itself.
  useEffect(() => {
    (async () => {
      try {
        const baseId = editId ?? copyId;
        const base = baseId ? await api<Expense>(`/expenses/${baseId}/`) : null;
        let list: User[];
        let gid = groupParam;
        if (base) {
          if (editId) setExisting(base);
          gid = base.group ? String(base.group) : undefined;
          setGroupId(gid);
          setPersonal(base.is_personal);
          setDescription(base.description);
          setCost(String(Number(base.cost)));
          setCurrency(base.currency);
          if (editId) setDate(base.date);
          setCategory(base.category);
          setCategoryTouched(true);
          setNotes(base.notes);
          setTagText(base.tags.join(", "));
          setRepeat(editId ? base.repeat_interval : "never");
          // Keep "no reminder" as it is when editing; only new repeating expenses default to 3 days.
          if (editId && base.repeat_interval !== "never") setReminderDays(base.bill_reminder_days ?? 0);
          setSplitType(base.split_type);
          setValues(Object.fromEntries(base.shares.map((s) => [s.user.id, s.split_value ? String(Number(s.split_value)) : ""])));
          setItems(base.items.map((i) => ({ ...i, price: String(Number(i.price)) })));
          const payers = base.shares.filter((s) => Number(s.paid_share) > 0);
          setPayer(payers.length > 1 ? "multiple" : (payers[0]?.user.id ?? me!.id));
          setPayerAmounts(Object.fromEntries(payers.map((s) => [s.user.id, String(Number(s.paid_share))])));
        }
        if (base?.is_personal || (!base && personalNew)) {
          list = [me!];
        } else if (gid) {
          const g = await api<GroupDetail>(`/groups/${gid}/`);
          setGroup(g);
          list = g.members;
          if (!base && g.default_split_type !== "equal") {
            setSplitType(g.default_split_type);
            setValues(Object.fromEntries(Object.entries(g.default_split).map(([id, v]) => [Number(id), v ?? ""])));
          }
        } else if (base) {
          list = base.shares.map((s) => s.user);
          if (!list.some((u) => u.id === me!.id)) list = [me!, ...list];
        } else {
          const f = await api<Friend>(`/friends/${friendId}/`);
          list = [me!, f];
        }
        setPeople(list);
        setIncluded(new Set(base ? base.shares.filter((s) => Number(s.owed_share) > 0).map((s) => s.user.id) : list.map((p) => p.id)));
        if (!base?.items.length) setItems([{ name: "", price: "", users: list.map((p) => p.id) }]);
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : "Could not load.");
      }
    })();
  }, [groupParam, friendId, editId, copyId, personalNew, me]);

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
    if (splitType === "itemized") return previewItemized(cost, items);
    const m = new Map<number, string>();
    for (const id of included) m.set(id, values[id] ?? "");
    return previewSplit(splitType, cost, m);
  }, [splitType, cost, included, values, items]);
  const costCents = Math.round(Number(cost || 0) * 100);
  const itemsTotal = items.reduce((a, i) => a + Math.round(Number(i.price || 0) * 100), 0);
  const payerTotal = Object.values(payerAmounts).reduce((a, v) => a + Math.round(Number(v || 0) * 100), 0);
  const payerError = !personal && payer === "multiple" && payerTotal !== costCents ? `Paid amounts add up to ${centsToString(payerTotal)}, not ${centsToString(costCents)}.` : "";
  const name = (p: User) => (p.id === me!.id ? "You" : p.name);
  const setItem = (idx: number, patch: Partial<Item>) => setItems(items.map((it, j) => (j === idx ? { ...it, ...patch } : it)));

  const save = async () => {
    if (!description.trim()) return setError("What was it for? Add a short description.");
    if (costCents <= 0) return setError("Enter the amount.");
    if (!personal && preview.error) return setError(preview.error);
    if (payerError) return setError(payerError);
    setBusy(true);
    setError("");
    const tags = tagText.split(/[,#]/).map((t) => t.trim()).filter(Boolean);
    const common = { description: description.trim(), cost, currency, date, category, notes, tags,
                     repeat_interval: repeat, bill_reminder_days: repeat === "never" ? null : reminderDays || null };
    let body: Record<string, unknown>;
    if (personal) {
      body = { ...common, is_personal: true };
    } else {
      body = { ...common, group: groupId ? Number(groupId) : null, split_type: splitType };
      if (splitType === "itemized") body.items = items.map((i, n) => ({ name: i.name.trim() || `Item ${n + 1}`, price: i.price, users: i.users }));
      else body.splits = [...included].map((id) => ({ user: id, value: splitType === "equal" ? null : values[id] || "0" }));
      if (payer === "multiple") body.payers = Object.entries(payerAmounts).filter(([, v]) => Number(v) > 0).map(([id, v]) => ({ user: Number(id), amount: v }));
      else body.paid_by = payer;
    }
    try {
      const saved = existing
        ? await api<Expense>(`/expenses/${existing.id}/`, { method: "PUT", body })
        : await api<Expense>("/expenses/", { method: "POST", body });
      if (prefill?.linkRow) {
        // Mark the bank line as handled, so it doesn't also get added as a personal spend.
        await api(`/imports/rows/${prefill.linkRow}/link/`, { method: "POST", body: { expense: saved.id } }).catch(() => toast("Saved, but the bank line wasn't marked as done. Skip it in the review."));
      }
      if (receipt) {
        try {
          await apiUpload(`/expenses/${saved.id}/receipt/`, receipt);
        } catch (e) {
          toast(`Saved, but the receipt didn't upload: ${e instanceof Error ? e.message : "try again from the expense"}`);
        }
      }
      toast(existing ? "Changes saved" : `Added "${saved.description}"`);
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
      setBusy(false);
    }
  };

  const title = existing ? "Edit expense" : personal ? "Add a personal spend" : group ? `Add to ${group.name}` : "Add an expense";
  if (loadError) return <FormScreen title={title} footer={<Button kind="secondary" title="Close" onPress={() => goBack()} />}><Notice kind="error">{loadError}</Notice></FormScreen>;
  if (!people) return <FormScreen title={title} footer={<View />}><Loading /></FormScreen>;

  const unit = SPLITS.find((s) => s.value === splitType)!.unit;
  const smallInput = { minHeight: 40, borderWidth: 1, borderColor: c.line, borderRadius: radius.s, paddingHorizontal: 10, color: c.ink, fontFamily: font.body, backgroundColor: c.inputBg };
  return (
    <FormScreen title={title} footer={<Button title={existing ? "Save changes" : "Add expense"} onPress={save} loading={busy} />}>
      {error ? <Notice kind="error">{error}</Notice> : null}
      {personal && !existing && <Text variant="small" tone="muted">Only you see this. It counts towards your budgets and spending, not towards any balance.</Text>}
      <Input label="What was it for?" value={description} onChangeText={setDescription} autoCapitalize="sentences" placeholder={personal ? "Groceries" : "Dinner at the beach"} />
      <View style={{ flexDirection: "row", gap: space.m, alignItems: "flex-end" }}>
        <View style={{ width: 110 }}><PickerField label="Currency" value={currency} onPress={() => setSheet("currency")} /></View>
        <View style={{ flex: 1 }}><Input label={splitType === "itemized" && !personal ? "Bill total" : "Amount"} value={cost} onChangeText={(v) => setCost(v.replace(",", "."))} keyboardType="decimal-pad" placeholder="0.00"
                                          style={{ fontFamily: font.display, fontSize: 22 }} /></View>
      </View>
      <View style={{ flexDirection: "row", gap: space.m }}>
        <DateField value={date} onChange={setDate} />
        <PickerField label={suggested ? "Category (suggested)" : "Category"} spoken={categoryLabel(category)} onPress={() => setSheet("category")}
                     value={<View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}><CategoryIcon category={category} size={18} /><Text numberOfLines={1} style={{ flex: 1 }}>{categoryLabel(category)}</Text></View>} />
      </View>

      {!personal && (
        <>
          <PickerField label="Paid by" value={payer === "multiple" ? "Several people" : name(people.find((p) => p.id === payer) ?? me!)} onPress={() => setSheet("payer")} />
          {payerError ? <Text variant="small" tone="error">{payerError}</Text> : null}

          <View style={{ gap: space.s }}>
            <Text variant="label" tone="muted">Split</Text>
            <Segmented scroll options={SPLITS.map(({ value, label }) => ({ value, label }))} value={splitType} onChange={setSplitType} />
            <Text variant="small" tone="muted">{SPLITS.find((s) => s.value === splitType)!.hint}</Text>

            {splitType === "itemized" && (
              <View style={{ gap: space.s }}>
                {items.map((it, idx) => (
                  <View key={idx} style={{ gap: 8, padding: space.m, borderRadius: radius.m, backgroundColor: c.sheet, borderWidth: 0.5, borderColor: c.line }}>
                    <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                      <TextInput value={it.name} onChangeText={(v) => setItem(idx, { name: v })} placeholder={`Item ${idx + 1}`} placeholderTextColor={c.muted}
                                 accessibilityLabel={`Item ${idx + 1} name`} style={[smallInput, { flex: 1 }]} />
                      <TextInput value={it.price} onChangeText={(v) => setItem(idx, { price: v.replace(",", ".") })} placeholder="0.00" placeholderTextColor={c.muted}
                                 keyboardType="decimal-pad" accessibilityLabel={`Item ${idx + 1} price`} style={[smallInput, { width: 90, textAlign: "right" }]} />
                      <Pressable accessibilityRole="button" accessibilityLabel={`Remove item ${idx + 1}`} disabled={items.length === 1} hitSlop={6}
                                 onPress={() => setItems(items.filter((_, j) => j !== idx))} style={{ opacity: items.length === 1 ? 0.3 : 1, padding: 4 }}>
                        <X size={18} color={c.muted} />
                      </Pressable>
                    </View>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {people.map((p) => {
                        const on = it.users.includes(p.id);
                        return (
                          <Pressable key={p.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${name(p)} had item ${idx + 1}`}
                                     onPress={() => setItem(idx, { users: on ? it.users.filter((u) => u !== p.id) : [...it.users, p.id] })}
                                     style={{ paddingHorizontal: 12, minHeight: 34, justifyContent: "center", borderRadius: 99, borderWidth: 1,
                                              borderColor: on ? c.solid : c.line, backgroundColor: on ? c.solid : "transparent" }}>
                            <Text variant="small" style={{ color: on ? c.onSolid : c.ink2 }}>{name(p)}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
                <Button kind="link" title="Add item" icon={<Plus size={16} color={c.link} />} onPress={() => setItems([...items, { name: "", price: "", users: people.map((p) => p.id) }])} />
                <Text variant="small" tone="muted">
                  Items: {formatMoney(itemsTotal / 100, currency)}
                  {costCents > 0 && itemsTotal > 0 && costCents !== itemsTotal
                    ? `. ${costCents > itemsTotal ? "Tax/tip" : "Discount"} of ${formatMoney(Math.abs(costCents - itemsTotal) / 100, currency)} is shared in proportion.` : ""}
                </Text>
              </View>
            )}

            <Card>
              {people.map((p, i) => {
                const on = splitType === "itemized" ? preview.owed.has(p.id) : included.has(p.id);
                const owed = preview.owed.get(p.id);
                return (
                  <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, minHeight: 58,
                                             borderTopWidth: i === 0 ? 0 : 0.5, borderTopColor: c.lineSoft, opacity: on ? 1 : 0.55 }}>
                    {splitType === "itemized" ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, paddingVertical: 8 }}>
                        <Avatar id={p.id} name={p.name} url={p.avatar_url} size={30} />
                        <Text numberOfLines={1} style={{ flex: 1 }}>{name(p)}</Text>
                      </View>
                    ) : (
                      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`Include ${name(p)}`} hitSlop={6}
                                 onPress={() => { const n = new Set(included); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); setIncluded(n); }}
                                 style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, paddingVertical: 8 }}>
                        {on ? <CircleCheck size={22} color={c.ink} /> : <Circle size={22} color={c.muted} />}
                        <Avatar id={p.id} name={p.name} url={p.avatar_url} size={30} />
                        <Text numberOfLines={1} style={{ flex: 1 }}>{name(p)}</Text>
                      </Pressable>
                    )}
                    {splitType !== "equal" && splitType !== "itemized" && on && (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <TextInput value={values[p.id] ?? ""} onChangeText={(v) => setValues({ ...values, [p.id]: v.replace(",", ".") })} keyboardType="decimal-pad"
                                   placeholder="0" placeholderTextColor={c.muted} accessibilityLabel={`${name(p)} ${unit || "amount"}`}
                                   style={[smallInput, { width: 62, minHeight: 38, textAlign: "right", paddingHorizontal: 8 }]} />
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
        </>
      )}

      <Input label="Notes (optional)" value={notes} onChangeText={setNotes} multiline autoCapitalize="sentences" style={{ minHeight: 70, textAlignVertical: "top" }} />
      <Input label="Tags (optional)" value={tagText} onChangeText={setTagText} placeholder="goa, work trip" autoCapitalize="none" />
      <View style={{ flexDirection: "row", gap: space.m }}>
        <PickerField label="Repeat" value={REPEATS.find((r) => r.value === repeat)!.label} onPress={() => setSheet("repeat")} />
        {repeat !== "never" && <PickerField label="Remind before" value={REMINDERS.find((r) => r.v === reminderDays)?.l ?? `${reminderDays} days before`} onPress={() => setSheet("reminder")} />}
      </View>
      {repeat !== "never" && (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Repeat size={15} color={c.muted} />
          <Text variant="small" tone="muted" style={{ flex: 1 }}>A copy is added automatically every {repeat.replace("ly", "")}, starting from the date above. It also shows under Bills.</Text>
        </View>
      )}

      {!existing && (
        <View style={{ gap: space.s }}>
          <Text variant="label" tone="muted">Receipt (optional)</Text>
          {receipt ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Paperclip size={16} color={c.ink} />
              <Text numberOfLines={1} style={{ flex: 1 }}>{receipt.name}</Text>
              <Button kind="link" small title="Remove" onPress={() => setReceipt(null)} />
            </View>
          ) : <PhotoButtons onPicked={setReceipt} onError={(m) => setError(m)} />}
        </View>
      )}

      <Sheet visible={sheet === "currency"} title="Currency" onClose={() => setSheet(null)}>
        {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((cur) => (
          <Choice key={cur} label={cur} selected={cur === currency} onPress={() => { setCurrency(cur); setSheet(null); }} />
        ))}
      </Sheet>
      <Sheet visible={sheet === "repeat"} title="Repeat" onClose={() => setSheet(null)}>
        {REPEATS.map((r) => <Choice key={r.value} label={r.label} selected={repeat === r.value} onPress={() => { setRepeat(r.value); setSheet(null); }} />)}
      </Sheet>
      <Sheet visible={sheet === "reminder"} title="Email a reminder" onClose={() => setSheet(null)}>
        {REMINDERS.map((r) => <Choice key={r.v} label={r.l} selected={reminderDays === r.v} onPress={() => { setReminderDays(r.v); setSheet(null); }} />)}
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
                       style={[smallInput, { width: 110, minHeight: 44, textAlign: "right" }]} />
          </View>
        ))}
        {payerError ? <Text variant="small" tone="error">{payerError}</Text> : null}
      </Sheet>
    </FormScreen>
  );
}
