import { Link, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { api } from "@/api";
import { useAuth } from "@/auth";
import { Button } from "@/ui/Button";
import { Input, type InputRef } from "@/ui/Input";
import { Brand, Notice, Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Create an account. Opened from an invite email, the link carries a signed `invite` token that pre-fills the form. */
export default function Register() {
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  const { register } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [inviteNote, setInviteNote] = useState("");
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<InputRef>(null);
  const passwordRef = useRef<InputRef>(null);

  useEffect(() => {
    if (!invite) return;
    api<{ email: string; name: string; registered: boolean }>(`/auth/invite-info/?token=${encodeURIComponent(invite)}`, { auth: false })
      .then((i) => {
        setEmail(i.email);
        setName(i.name);
        setInviteNote(i.registered ? "You already have an account. Log in instead." : "A friend added you. Choose a password to finish your account.");
      })
      .catch((e) => setError(e.message));
  }, [invite]);

  const submit = async () => {
    if (busy) return;
    if (!name.trim()) return setError("Enter your name.");
    if (!EMAIL.test(email.trim())) return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Use at least 8 characters for your password.");
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const msg = await register(name.trim(), email.trim().toLowerCase(), password, invite);
      if (msg) {
        setNotice(msg); // invited address: we emailed a link to finish
        setBusy(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create your account.");
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Brand />
      <View style={{ gap: 6 }}>
        <Text variant="title">Create your account</Text>
        <Text tone="muted">Split bills and keep track of who owes whom.</Text>
      </View>
      {inviteNote ? <Notice kind="good">{inviteNote}</Notice> : null}
      {notice ? <Notice kind="good">{notice}</Notice> : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="Your name" value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name" textContentType="name"
             returnKeyType="next" onSubmitEditing={() => emailRef.current?.focus()} />
      <Input ref={emailRef} label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email"
             textContentType="emailAddress" editable={!(invite && email)} returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
      <Input ref={passwordRef} label="Password" secure value={password} onChangeText={setPassword} autoComplete="new-password"
             textContentType="newPassword" hint="At least 8 characters." returnKeyType="go" onSubmitEditing={submit} />
      <Button title="Create account" onPress={submit} loading={busy} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "center" }}>
        <Text variant="small" tone="muted">Already have an account?</Text>
        <Link href="/login" asChild><Button kind="link" title="Log in" /></Link>
      </View>
    </Screen>
  );
}
