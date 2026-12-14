import { useLocalSearchParams } from "expo-router";
import { goBack } from "@/nav";
import { ArrowDown } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/api";
import { useAuth } from "@/auth";
import { font, space, useColors } from "@/theme";
import { CURRENCIES, type Expense, type Friend, type GroupDetail, type User } from "@/types";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Choice, DateField, PickerField, todayISO } from "@/ui/Fields";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Loading } from "@/ui/List";
import { Notice } from "@/ui/Screen";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

/**
 * Record a payment made outside Splitly (cash, UPI). Pre-filled from a suggested payment when given from/to/amount.
 * ?edit=ID corrects a payment that was recorded wrongly.
 */
export default function SettleUp() {
  const p = useLocalSearchParams<{ group?: string; friend?: string; from?: string; to?: string; amount?: string; currency?: string; edit?: string }>();
  const c = useColors();
  const { user: me } = useAuth();
  const toast = useToast();
  const [people, setPeople] = useState<User[] | null>(null);
  const [from, setFrom] = useState<number>(p.from ? Number(p.from) : me!.id);
  const [to, setTo] = useState<number | null>(p.to ? Number(p.to) : null);
  const [amount, setAmount] = useState(p.amount ? String(Number(p.amount)) : "");
  const [currency, setCurrency] = useState(p.currency || me!.default_currency || "INR");
  const [date, setDate] = useState(todayISO());
  const [editing, setEditing] = useState<Expense | null>(null);
  const [groupId, setGroupId] = useState(p.group);
  const [sheet, setSheet] = useState<null | "from" | "to" | "currency">(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        if (p.edit) {
          const e = await api<Expense>(`/expenses/${p.edit}/`);
          setEditing(e);
          setGroupId(e.group ? String(e.group) : undefined);
          setPeople(e.group ? (await api<GroupDetail>(`/groups/${e.group}/`)).members : e.shares.map((s) => s.user));
          setFrom(e.shares.find((s) => Number(s.paid_share) > 0)?.user.id ?? me!.id);
          setTo(e.shares.find((s) => Number(s.owed_share) > 0)?.user.id ?? null);
          setAmount(String(Number(e.cost)));
          setCurrency(e.currency);
          setDate(e.date);
        } else if (p.group) {
          const g = await api<GroupDetail>(`/groups/${p.group}/`);
          setPeople(g.members);
          if (to === null) setTo(g.members.find((m) => m.id !== me!.id)?.id ?? null);
        } else if (p.friend) {
          const f = await api<Friend>(`/friends/${p.friend}/`);
          setPeople([me!, f]);
          // Whoever owes pays: if the friend owes you, they're the payer.
          const [cur, bal] = Object.entries(f.balance)[0] ?? [];
          if (!p.from && bal) {
            const owesMe = Number(bal) > 0;
            setFrom(owesMe ? f.id : me!.id);
            setTo(owesMe ? me!.id : f.id);
            setAmount(String(Math.abs(Number(bal))));
            setCurrency(cur);
          } else if (to === null) setTo(f.id);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const name = (id: number | null) => (id === me!.id ? "You" : people?.find((u) => u.id === id)?.name ?? "Choose");
  const save = async () => {
    if (from === to || to === null) return setError("Pick two different people.");
    if (!(Number(amount) > 0)) return setError("Enter the amount paid.");
    setBusy(true);
    setError("");
    try {
      const body = { group: groupId ? Number(groupId) : null, from_user: from, to_user: to, amount, currency, date, notes: editing?.notes ?? "" };
      if (editing) await api(`/expenses/${editing.id}/`, { method: "PUT", body });
      else await api("/payments/", { method: "POST", body });
      toast(`${editing ? "Updated" : "Recorded"}: ${name(from)} paid ${name(to) === "You" ? "you" : name(to)}`);
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record the payment.");
      setBusy(false);
    }
  };

  const personSheet = (which: "from" | "to") => (
    <Sheet visible={sheet === which} title={which === "from" ? "Who paid?" : "Paid to"} onClose={() => setSheet(null)}>
      {people?.map((u) => (
        <Choice key={u.id} label={u.id === me!.id ? "You" : u.name} selected={(which === "from" ? from : to) === u.id}
                left={<Avatar id={u.id} name={u.name} url={u.avatar_url} size={30} />}
                onPress={() => { (which === "from" ? setFrom : setTo)(u.id); setSheet(null); }} />
      ))}
    </Sheet>
  );

  return (
    <FormScreen title={editing ? "Edit payment" : "Settle up"} footer={<Button kind="accent" title={editing ? "Save changes" : "Record payment"} onPress={save} loading={busy} />}>
      {error ? <Notice kind="error">{error}</Notice> : null}
      {!people ? <Loading /> : (
        <>
          <PickerField label="Who paid" value={name(from)} onPress={() => setSheet("from")} />
          <View style={{ alignItems: "center" }}><ArrowDown size={22} color={c.muted} /></View>
          <PickerField label="Paid to" value={name(to)} onPress={() => setSheet("to")} />
          <View style={{ flexDirection: "row", gap: space.m, alignItems: "flex-end" }}>
            <View style={{ width: 110 }}><PickerField label="Currency" value={currency} onPress={() => setSheet("currency")} /></View>
            <View style={{ flex: 1 }}><Input label="Amount" value={amount} onChangeText={(v) => setAmount(v.replace(",", "."))} keyboardType="decimal-pad"
                                              style={{ fontFamily: font.display, fontSize: 22 }} /></View>
          </View>
          <DateField value={date} onChange={setDate} />
          <Text variant="small" tone="muted">This records a payment you made outside Splitly, like cash or UPI. No money is moved.</Text>
          {personSheet("from")}
          {personSheet("to")}
          <Sheet visible={sheet === "currency"} title="Currency" onClose={() => setSheet(null)}>
            {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((cur) => (
              <Choice key={cur} label={cur} selected={cur === currency} onPress={() => { setCurrency(cur); setSheet(null); }} />
            ))}
          </Sheet>
        </>
      )}
    </FormScreen>
  );
}
