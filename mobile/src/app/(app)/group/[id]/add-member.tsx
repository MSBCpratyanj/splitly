import { useLocalSearchParams } from "expo-router";
import { goBack } from "@/nav";
import { useState } from "react";
import { api } from "@/api";
import { Button } from "@/ui/Button";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Notice } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

export default function AddMember() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.");
    setBusy(true);
    setError("");
    try {
      await api(`/groups/${id}/members/`, { method: "POST", body: { name: name.trim(), email: email.trim().toLowerCase() } });
      toast(`Added ${name.trim() || email.trim()}`);
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add them.");
      setBusy(false);
    }
  };
  return (
    <FormScreen title="Add a person" footer={<Button title="Add to group" onPress={save} loading={busy} />}>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="Name" value={name} onChangeText={setName} autoCapitalize="words" autoFocus />
      <Input label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" returnKeyType="go" onSubmitEditing={save} />
      <Text variant="small" tone="muted">If they're not on Splitly yet, they get an email invite and can join with this address.</Text>
    </FormScreen>
  );
}
