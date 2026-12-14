import { Link, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";
import { api } from "@/api";
import { useAuth } from "@/auth";
import type { AuthResult } from "@/types";
import { Button } from "@/ui/Button";
import { Input, type InputRef } from "@/ui/Input";
import { Brand, Notice, Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

/** Opened from the reset email: splitly://reset-password?uid=...&token=... */
export default function ResetPassword() {
  const { uid, token } = useLocalSearchParams<{ uid?: string; token?: string }>();
  const { acceptAuth } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const confirmRef = useRef<InputRef>(null);

  const submit = async () => {
    if (busy) return;
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError("");
    try {
      const r = await api<AuthResult>("/auth/password-reset/confirm/", { method: "POST", auth: false, body: { uid, token, password } });
      await acceptAuth(r); // logs in; the root layout moves to the app
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reset your password.");
      setBusy(false);
    }
  };

  if (!uid || !token) {
    return (
      <Screen>
        <Brand />
        <Text variant="title">This link is incomplete</Text>
        <Text tone="muted">Open the link from your email on this phone, or ask for a new one.</Text>
        <Link href="/forgot" asChild><Button title="Send a new link" /></Link>
      </Screen>
    );
  }

  return (
    <Screen>
      <Brand />
      <View style={{ gap: 6 }}>
        <Text variant="title">Choose a new password</Text>
        <Text tone="muted">You'll be logged in once it's saved.</Text>
      </View>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="New password" secure value={password} onChangeText={setPassword} autoComplete="new-password" textContentType="newPassword"
             hint="At least 8 characters." returnKeyType="next" onSubmitEditing={() => confirmRef.current?.focus()} />
      <Input ref={confirmRef} label="Repeat it" secure value={confirm} onChangeText={setConfirm} autoComplete="new-password" textContentType="newPassword"
             returnKeyType="go" onSubmitEditing={submit} />
      <Button title="Save and log in" onPress={submit} loading={busy} />
      <View style={{ alignItems: "center" }}>
        <Link href="/forgot" asChild><Button kind="link" title="Need a new link?" /></Link>
      </View>
    </Screen>
  );
}
