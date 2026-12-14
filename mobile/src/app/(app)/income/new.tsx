import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/api";
import { useAuth } from "@/auth";
import { goBack } from "@/nav";
import { font, space } from "@/theme";
import { CURRENCIES, INCOME_CATEGORIES, type Income } from "@/types";
import { Button } from "@/ui/Button";
import { confirm } from "@/ui/confirm";
import { Choice, DateField, PickerField, todayISO } from "@/ui/Fields";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Loading } from "@/ui/List";
import { Notice } from "@/ui/Screen";
import { Sheet } from "@/ui/Sheet";
import { useToast } from "@/ui/Toast";

/** Add money in (salary, refunds…), or change/delete it with ?edit=ID. */
export default function IncomeForm() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const { user: me } = useAuth();
  const toast = useToast();
  const [existing, setExisting] = useState<Income | null>(null);
  const [loading, setLoading] = useState(!!edit);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(me!.default_currency || "INR");
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState("salary");
  const [sheet, setSheet] = useState<null | "currency" | "type">(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!edit) return;
    api<Income>(`/income/${edit}/`).then((i) => {
      setExisting(i);
      setDescription(i.description);
      setAmount(String(Number(i.amount)));
      setCurrency(i.currency);
      setDate(i.date);
      setCategory(i.category);
    }).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [edit]);

  const save = async () => {
    if (!description.trim()) return setError("What is it? For example: December salary.");
    if (!(Number(amount) > 0)) return setError("Enter the amount.");
    setBusy(true);
    setError("");
    try {
      const body = { description: description.trim(), amount, currency, date, category, tags: existing?.tags ?? [] };
      if (existing) await api(`/income/${existing.id}/`, { method: "PUT", body });
      else await api("/income/", { method: "POST", body });
      toast(existing ? "Income updated" : "Income added");
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!existing || !(await confirm(`Delete "${existing.description}"?`, "This income will be removed from your Money totals.", "Delete"))) return;
    try {
      await api(`/income/${existing.id}/`, { method: "DELETE" });
      toast("Income deleted");
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete.");
    }
  };

  const title = edit ? "Edit income" : "Add income";
  if (loading) return <FormScreen title={title} footer={<View />}><Loading /></FormScreen>;
  return (
    <FormScreen title={title} footer={
      <>
        <Button title={existing ? "Save changes" : "Add income"} onPress={save} loading={busy} />
        {existing && <Button kind="danger" title="Delete" onPress={remove} />}
      </>
    }>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="What is it?" value={description} onChangeText={setDescription} autoCapitalize="sentences" placeholder="December salary" />
      <View style={{ flexDirection: "row", gap: space.m, alignItems: "flex-end" }}>
        <View style={{ width: 110 }}><PickerField label="Currency" value={currency} onPress={() => setSheet("currency")} /></View>
        <View style={{ flex: 1 }}><Input label="Amount" value={amount} onChangeText={(v) => setAmount(v.replace(",", "."))} keyboardType="decimal-pad" placeholder="0.00"
                                          style={{ fontFamily: font.display, fontSize: 22 }} /></View>
      </View>
      <View style={{ flexDirection: "row", gap: space.m }}>
        <DateField value={date} onChange={setDate} />
        <PickerField label="Type" value={INCOME_CATEGORIES[category] ?? category} onPress={() => setSheet("type")} />
      </View>
      <Sheet visible={sheet === "currency"} title="Currency" onClose={() => setSheet(null)}>
        {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((cur) => (
          <Choice key={cur} label={cur} selected={cur === currency} onPress={() => { setCurrency(cur); setSheet(null); }} />
        ))}
      </Sheet>
      <Sheet visible={sheet === "type"} title="Type of income" onClose={() => setSheet(null)}>
        {Object.entries(INCOME_CATEGORIES).map(([k, l]) => <Choice key={k} label={l} selected={category === k} onPress={() => { setCategory(k); setSheet(null); }} />)}
      </Sheet>
    </FormScreen>
  );
}
