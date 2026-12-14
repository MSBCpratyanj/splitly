import { Plus } from "lucide-react-native";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { CATEGORY_TREE } from "../categories";
import { CategoryIcon } from "../icons";
import { createOwnCategory, useOwnCategories } from "../ownCategories";
import { font, radius, space, useColors } from "../theme";
import { Button } from "./Button";
import { Choice } from "./Fields";
import { Text } from "./Text";

/**
 * The list inside a category sheet: your own categories first (with "New category…", picked straight away),
 * then the standard ones. On shared expenses, everyone else sees your own categories as "Other".
 */
export function CategoryChoices({ value, onPick, personal = true }: { value: string; onPick: (key: string) => void; personal?: boolean }) {
  const own = useOwnCategories();
  return (
    <>
      {personal && (
        <View style={{ gap: space.s, marginBottom: space.m }}>
          <Text variant="label" tone="muted">Your categories</Text>
          {own.map((oc) => <Choice key={oc.key} label={oc.name} left={<CategoryIcon category={oc.key} />} selected={value === oc.key} onPress={() => onPick(oc.key)} />)}
          <NewCategory onMade={onPick} />
          <Text variant="label" tone="muted" style={{ marginTop: space.s }}>Standard categories</Text>
        </View>
      )}
      {Object.entries(CATEGORY_TREE).map(([k, cat]) => (
        <View key={k}>
          <Choice label={cat.label} selected={value === k} left={<CategoryIcon category={k} />} onPress={() => onPick(k)} />
          {Object.entries(cat.children).map(([ck, cl]) => (
            <View key={ck} style={{ paddingLeft: 36 }}>
              <Choice label={cl} selected={value === `${k}/${ck}`} onPress={() => onPick(`${k}/${ck}`)} />
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

/** "New category" row: tap to type a name, then Add. */
export function NewCategory({ onMade }: { onMade: (key: string) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) return <Choice label="New category…" detail="Only you see its name; others see Other" left={<Plus size={20} color={c.link} />} onPress={() => setOpen(true)} />;
  const add = async () => {
    if (!name.trim()) return setError("Give it a name.");
    setBusy(true);
    setError("");
    try {
      const made = await createOwnCategory(name);
      setName("");
      setOpen(false);
      onMade(made.key);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add it.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", gap: space.s, alignItems: "center" }}>
        <TextInput value={name} onChangeText={setName} autoFocus maxLength={40} placeholder="e.g. Pets, Gym, Gifts" placeholderTextColor={c.muted}
                   accessibilityLabel="New category name" onSubmitEditing={add} returnKeyType="done"
                   style={{ flex: 1, minHeight: 46, borderWidth: 1, borderColor: c.line, borderRadius: radius.s, paddingHorizontal: 12, color: c.ink, fontFamily: font.body, backgroundColor: c.inputBg }} />
        <Button small title="Add" onPress={add} loading={busy} />
      </View>
      {error ? <Text variant="small" tone="error">{error}</Text> : null}
    </View>
  );
}
