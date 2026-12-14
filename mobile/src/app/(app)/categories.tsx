import { Pencil, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { api } from "@/api";
import { setOwnCategories, type OwnCategory } from "@/categories";
import { CategoryIcon } from "@/icons";
import { formatMoney } from "@/money";
import { createOwnCategory, loadOwnCategories, useOwnCategories } from "@/ownCategories";
import { font, radius, space, useColors } from "@/theme";
import { Button } from "@/ui/Button";
import { confirm } from "@/ui/confirm";
import { FormScreen } from "@/ui/Form";
import { Card, Empty } from "@/ui/List";
import { Notice } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";
import { goBack } from "@/nav";

/** Your own categories: add, rename, delete. Limits are set from Money > Budgets. */
export default function OwnCategories() {
  const c = useColors();
  const toast = useToast();
  const own = useOwnCategories();
  const [editing, setEditing] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");

  const input = { flex: 1, minHeight: 44, borderWidth: 1, borderColor: c.line, borderRadius: radius.s, paddingHorizontal: 12, color: c.ink, fontFamily: font.body, backgroundColor: c.inputBg };
  const add = async () => {
    if (!newName.trim()) return;
    setError("");
    try {
      const made = await createOwnCategory(newName);
      setNewName("");
      toast(`Added "${made.name}"`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add.");
    }
  };
  const rename = async (oc: OwnCategory) => {
    setError("");
    try {
      const saved = await api<OwnCategory>(`/my-categories/${oc.id}/`, { method: "PATCH", body: { name } });
      setOwnCategories(own.map((x) => (x.id === oc.id ? saved : x)));
      setEditing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not rename.");
    }
  };
  const remove = async (oc: OwnCategory) => {
    const body = `Its spends move to General${oc.budget ? " and its monthly limit is removed" : ""}.`;
    if (!(await confirm(`Delete "${oc.name}"?`, body, "Delete"))) return;
    try {
      await api(`/my-categories/${oc.id}/`, { method: "DELETE" });
      await loadOwnCategories();
      toast(`Deleted "${oc.name}"`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete.");
    }
  };

  return (
    <FormScreen title="Your categories" footer={<Button kind="secondary" title="Done" onPress={() => goBack()} />}>
      <Text tone="muted">Make categories of your own, like Pets or Gym. Only you see their names: on shared expenses, everyone else sees "Other". Set a monthly limit for any of them from Money, Budgets.</Text>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <View style={{ flexDirection: "row", gap: space.s, alignItems: "center" }}>
        <TextInput value={newName} onChangeText={setNewName} maxLength={40} placeholder="New category name" placeholderTextColor={c.muted}
                   accessibilityLabel="New category name" onSubmitEditing={add} returnKeyType="done" style={input} />
        <Button small title="Add" onPress={add} disabled={!newName.trim()} />
      </View>
      {own.length === 0 ? <Empty title="None yet" body="Add one above, or when you add a personal spend." /> : (
        <Card>
          {own.map((oc, i) => (
            <View key={oc.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, minHeight: 58, borderTopWidth: i ? 0.5 : 0, borderTopColor: c.lineSoft }}>
              <CategoryIcon category={oc.key} />
              {editing === oc.id ? (
                <>
                  <TextInput value={name} onChangeText={setName} autoFocus maxLength={40} accessibilityLabel={`New name for ${oc.name}`} onSubmitEditing={() => rename(oc)} style={input} />
                  <Button small title="Save" onPress={() => rename(oc)} disabled={!name.trim()} />
                </>
              ) : (
                <>
                  <View style={{ flex: 1 }}>
                    <Text variant="label">{oc.name}</Text>
                    <Text variant="small" tone="muted">{oc.budget ? `Limit ${formatMoney(oc.budget.amount, oc.budget.currency)} a month` : "No limit"}</Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Rename ${oc.name}`} hitSlop={8} onPress={() => { setEditing(oc.id); setName(oc.name); }} style={{ padding: 6 }}>
                    <Pencil size={18} color={c.muted} />
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${oc.name}`} hitSlop={8} onPress={() => remove(oc)} style={{ padding: 6 }}>
                    <Trash2 size={18} color={c.muted} />
                  </Pressable>
                </>
              )}
            </View>
          ))}
        </Card>
      )}
    </FormScreen>
  );
}
