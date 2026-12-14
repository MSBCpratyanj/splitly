import { goBack } from "@/nav";
import { useState } from "react";
import { api } from "@/api";
import { useAuth } from "@/auth";
import type { AuthResult } from "@/types";
import { Button } from "@/ui/Button";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Notice } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

export default function ChangePassword() {
  const { user, acceptAuth } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user!.has_password) {
    return (
      <FormScreen title="Set a password" footer={<Button kind="secondary" title="Close" onPress={() => goBack()} />}>
        <Text>You don't have a password yet: you sign in with Google or email links.</Text>
        <Text tone="muted">To set one, log out and choose "Forgot password?". We'll email you a link.</Text>
      </FormScreen>
    );
  }

  const save = async () => {
    if (!current) return setError("Enter your current password.");
    if (next.length < 8) return setError("Use at least 8 characters for the new password.");
    setBusy(true);
    setError("");
    try {
      await acceptAuth(await api<AuthResult>("/auth/change-password/", { method: "POST", body: { current_password: current, new_password: next } }));
      toast("Password changed. Other devices were logged out.");
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change your password.");
      setBusy(false);
    }
  };
  return (
    <FormScreen title="Change password" footer={<Button title="Change password" onPress={save} loading={busy} />}>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="Current password" secure value={current} onChangeText={setCurrent} autoComplete="current-password" textContentType="password" />
      <Input label="New password" secure value={next} onChangeText={setNext} autoComplete="new-password" textContentType="newPassword" hint="At least 8 characters." />
      <Text variant="small" tone="muted">For safety, this logs you out on your other devices.</Text>
    </FormScreen>
  );
}
