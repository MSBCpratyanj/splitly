import { Link, router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { storage, WELCOME_SEEN } from "@/storage";
import { View } from "react-native";
import { useAuth } from "@/auth";
import { Button } from "@/ui/Button";
import { Input, type InputRef } from "@/ui/Input";
import { Brand, Notice, Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<InputRef>(null);

  // First launch: show the welcome slides once.
  useEffect(() => {
    storage.get(WELCOME_SEEN).then((seen) => { if (!seen) router.replace("/welcome"); }).catch(() => undefined);
  }, []);

  const submit = async () => {
    if (busy) return;
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await login(email.trim().toLowerCase(), password); // success flips the root layout to the app
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not log in.");
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Brand />
      <View style={{ gap: 6 }}>
        <Text variant="title">Log in</Text>
        <Text tone="muted">Pick up where you left off.</Text>
      </View>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress"
             returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
      <Input ref={passwordRef} label="Password" secure value={password} onChangeText={setPassword} autoComplete="current-password"
             textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
      <Button title="Log in" onPress={submit} loading={busy} />
      <View style={{ alignItems: "center", gap: 4 }}>
        <Link href="/forgot" asChild><Button kind="link" title="Forgot password?" /></Link>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text variant="small" tone="muted">New here?</Text>
          <Link href="/register" asChild><Button kind="link" title="Create an account" /></Link>
        </View>
      </View>
    </Screen>
  );
}
