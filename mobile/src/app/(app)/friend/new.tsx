import { router } from "expo-router";
import { useState } from "react";
import { api } from "@/api";
import type { User } from "@/types";
import { Button } from "@/ui/Button";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Notice } from "@/ui/Screen";
import { Text } from "@/ui/Text";

export default function NewFriend() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.");
    setBusy(true);
    setError("");
    try {
      const f = await api<User>("/friends/", { method: "POST", body: { name: name.trim(), email: email.trim().toLowerCase() } });
      router.replace(`/friend/${f.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add your friend.");
      setBusy(false);
    }
  };
  return (
    <FormScreen title="Add a friend" footer={<Button title="Add friend" onPress={save} loading={busy} />}>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="Name" value={name} onChangeText={setName} autoCapitalize="words" autoFocus />
      <Input label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" returnKeyType="go" onSubmitEditing={save} />
      <Text variant="small" tone="muted">If they're not on Splitly yet, they'll get an email so they can see what you share.</Text>
    </FormScreen>
  );
}
