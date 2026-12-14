import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api";
import type { Group } from "@/types";
import { Button } from "@/ui/Button";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Notice } from "@/ui/Screen";
import { Segmented } from "@/ui/Segmented";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

const TYPES = [{ value: "trip", label: "Trip" }, { value: "home", label: "Home" }, { value: "couple", label: "Couple" }, { value: "other", label: "Other" }] as const;

export default function NewGroup() {
  const toast = useToast();
  const [name, setName] = useState("");
  const [type, setType] = useState<"trip" | "home" | "couple" | "other">("trip");
  const [people, setPeople] = useState([{ name: "", email: "" }]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) return setError("Give the group a name.");
    setBusy(true);
    setError("");
    try {
      const g = await api<Group>("/groups/", { method: "POST", body: {
        name: name.trim(), group_type: type,
        new_members: people.filter((p) => p.email.trim()).map((p) => ({ email: p.email.trim().toLowerCase(), name: p.name.trim() })),
      } });
      toast(`Created "${g.name}"`);
      router.replace(`/group/${g.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the group.");
      setBusy(false);
    }
  };

  return (
    <FormScreen title="New group" footer={<Button title="Create group" onPress={save} loading={busy} />}>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="Group name" value={name} onChangeText={setName} autoCapitalize="words" placeholder="Goa trip" autoFocus />
      <View style={{ gap: 8 }}>
        <Text variant="label" tone="muted">Type</Text>
        <Segmented options={[...TYPES]} value={type} onChange={setType} />
      </View>
      <Text variant="label" tone="muted">People (you're added automatically)</Text>
      {people.map((p, i) => (
        <View key={i} style={{ gap: 10 }}>
          <Input label={`Person ${i + 1}: name`} value={p.name} autoCapitalize="words" onChangeText={(v) => setPeople(people.map((q, j) => (j === i ? { ...q, name: v } : q)))} />
          <Input label={`Person ${i + 1}: email`} value={p.email} keyboardType="email-address" onChangeText={(v) => setPeople(people.map((q, j) => (j === i ? { ...q, email: v } : q)))} />
        </View>
      ))}
      <Button kind="link" title="+ Add another person" onPress={() => setPeople([...people, { name: "", email: "" }])} />
      <Text variant="small" tone="muted">People without Splitly get an email invite. You can add more later.</Text>
    </FormScreen>
  );
}
