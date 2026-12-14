import { router, useLocalSearchParams } from "expo-router";
import { Plus } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api";
import { CATEGORY_TREE } from "@/categories";
import { CategoryIcon } from "@/icons";
import { goBack } from "@/nav";
import { createOwnCategory, useOwnCategories } from "@/ownCategories";
import { space, useColors } from "@/theme";
import { Button } from "@/ui/Button";
import { Choice } from "@/ui/Fields";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Notice } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

const NEW = "__new__";

/**
 * Set (or change) a monthly limit: for everything, a standard category, one of your own,
 * or a brand-new category of your own (name + limit in one step). Changing one passes ?category=&amount=.
 */
export default function BudgetForm() {
  const p = useLocalSearchParams<{ category?: string; amount?: string; currency?: string; label?: string; taken?: string; new?: string }>();
  const c = useColors();
  const toast = useToast();
  const own = useOwnCategories();
  const editing = !!p.amount;
  const taken = (p.taken ?? "").split(",").filter(Boolean);
  const currency = p.currency || "INR";
  const [category, setCategory] = useState(p.category ?? (p.new ? NEW : taken.includes("all") ? NEW : "all"));
  const [name, setName] = useState("");
  const [amount, setAmount] = useState(p.amount ? String(Number(p.amount)) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (category === NEW && !name.trim()) return setError("Name your new category, e.g. Pets or Gym.");
    if (!(Number(amount) > 0)) return setError("Enter a monthly limit.");
    setBusy(true);
    setError("");
    try {
      if (category === NEW) {
        const made = await createOwnCategory(name, amount, currency);
        toast(`Added "${made.name}" with a ${amount} ${currency} monthly limit`);
      } else {
        await api("/budgets/", { method: "POST", body: { category, amount, currency } });
        toast(editing ? "Budget changed" : "Budget set");
      }
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
      setBusy(false);
    }
  };

  const option = (k: string, label: string, left?: React.ReactNode) => {
    const used = taken.includes(k);
    return (
      <View key={k} style={{ opacity: used ? 0.45 : 1 }} pointerEvents={used ? "none" : "auto"}>
        <Choice label={label} detail={used ? "Already has a budget" : undefined} selected={category === k} onPress={() => setCategory(k)} left={left} />
      </View>
    );
  };
  return (
    <FormScreen title={editing ? `Change the ${p.label ?? ""} budget` : "Set a monthly budget"}
                footer={<Button title={category === NEW ? "Add category and limit" : "Save budget"} onPress={save} loading={busy} />}>
      {error ? <Notice kind="error">{error}</Notice> : null}
      {category === NEW && (
        <Input label="New category name" value={name} onChangeText={setName} maxLength={40} placeholder="e.g. Pets, Gym, Gifts" autoCapitalize="sentences" />
      )}
      <Input label={`Monthly limit (${currency})`} value={amount} onChangeText={(v) => setAmount(v.replace(",", "."))} keyboardType="decimal-pad" placeholder="10000" />
      {!editing && (
        <View style={{ gap: space.s }}>
          <Text variant="label" tone="muted">For</Text>
          <Choice label="A new category of my own" detail="Only you see it. Use it on your personal spends." selected={category === NEW}
                  onPress={() => setCategory(NEW)} left={<Plus size={20} color={c.link} />} />
          {own.length > 0 && <Text variant="label" tone="muted" style={{ marginTop: space.s }}>Your categories</Text>}
          {own.map((oc) => option(oc.key, oc.name, <CategoryIcon category={oc.key} />))}
          <Text variant="label" tone="muted" style={{ marginTop: space.s }}>Standard</Text>
          {option("all", "Everything I spend")}
          {Object.entries(CATEGORY_TREE).map(([k, cat]) => option(k, cat.label, <CategoryIcon category={k} />))}
        </View>
      )}
      <Text variant="small" tone="muted">
        {category === NEW || category.startsWith("my/")
          ? "Counts the personal spends you put in this category, each month."
          : "Counts your personal spends plus your share of group expenses, each month."}
      </Text>
      {!editing && own.length > 0 && <Button kind="link" small title="Rename or delete your categories" onPress={() => router.push("/categories")} />}
    </FormScreen>
  );
}
