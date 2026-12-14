import { Link } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api";
import { Button } from "@/ui/Button";
import { Input } from "@/ui/Input";
import { Brand, Notice, Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Ask for a reset link or a one-time login link. The server answers the same way whether or not the email has an account. */
export default function Forgot() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"reset" | "magic" | null>(null);

  const send = async (kind: "reset" | "magic") => {
    if (busy) return;
    if (!EMAIL.test(email.trim())) return setError("Enter the email you signed up with.");
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      const r = await api<{ detail: string }>(kind === "reset" ? "/auth/password-reset/" : "/auth/magic-link/", {
        method: "POST",
        auth: false,
        body: { email: email.trim().toLowerCase() },
      });
      setNotice(`${r.detail} Check your inbox, and your spam folder.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the email.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <Brand />
      <View style={{ gap: 6 }}>
        <Text variant="title">Can't log in?</Text>
        <Text tone="muted">We'll email you a link. Open it on this phone and you're back in.</Text>
      </View>
      {notice ? <Notice kind="good">{notice}</Notice> : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="Your email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress"
             returnKeyType="go" onSubmitEditing={() => send("reset")} />
      <Button title="Email me a reset link" onPress={() => send("reset")} loading={busy === "reset"} disabled={busy === "magic"} />
      <Button kind="secondary" title="Email me a one-time login link" onPress={() => send("magic")} loading={busy === "magic"} disabled={busy === "reset"} />
      <View style={{ alignItems: "center" }}>
        <Link href="/login" asChild><Button kind="link" title="Back to log in" /></Link>
      </View>
    </Screen>
  );
}
