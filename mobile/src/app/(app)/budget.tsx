import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api";
import { CATEGORY_TREE } from "@/categories";
import { CategoryIcon } from "@/icons";
import { goBack } from "@/nav";
import { space } from "@/theme";
import { Button } from "@/ui/Button";
import { Choice } from "@/ui/Fields";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Notice } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

/** Set (or change) a monthly budget: for everything, or one category. Changing one passes ?category=&amount=. */
export default function BudgetForm() {
  const p = useLocalSearchParams<{ category?: string; amount?: string; currency?: string; label?: string; taken?: string }>();
  const toast = useToast();
  const editing = !!p.amount;
  const taken = (p.taken ?? "").split(",").filter(Boolean);
  const currency = p.currency || "INR";
  const [category, setCategory] = useState(p.category ?? (taken.includes("all") ? "food" : "all"));
  const [amount, setAmount] = useState(p.amount ? String(Number(p.amount)) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!(Number(amount) > 0)) return setError("Enter a monthly limit.");
    setBusy(true);
    setError("");
    try {
      await api("/budgets/", { method: "POST", body: { category, amount, currency } });
      toast(editing ? "Budget changed" : "Budget set");
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
      setBusy(false);
    }
  };
  const options: [string, string][] = [["all", "Everything I spend"], ...Object.entries(CATEGORY_TREE).map(([k, c]) => [k, c.label] as [string, string])];
  return (
    <FormScreen title={editing ? `Change the ${p.label ?? ""} budget` : "Set a monthly budget"} footer={<Button title="Save budget" onPress={save} loading={busy} />}>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label={`Monthly limit (${currency})`} value={amount} onChangeText={(v) => setAmount(v.replace(",", "."))} keyboardType="decimal-pad" placeholder="10000" />
      {!editing && (
        <View style={{ gap: space.s }}>
          <Text variant="label" tone="muted">For</Text>
          {options.map(([k, l]) => {
            const used = taken.includes(k);
            return (
              <View key={k} style={{ opacity: used ? 0.45 : 1 }} pointerEvents={used ? "none" : "auto"}>
                <Choice label={l} detail={used ? "Already has a budget" : undefined} selected={category === k} onPress={() => setCategory(k)}
                        left={k === "all" ? undefined : <CategoryIcon category={k} />} />
              </View>
            );
          })}
        </View>
      )}
      <Text variant="small" tone="muted">Counts your personal spends plus your share of group expenses, each month.</Text>
    </FormScreen>
  );
}
