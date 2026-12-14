import { router } from "expo-router";
import { useState } from "react";
import { Button } from "@/ui/Button";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Notice } from "@/ui/Screen";
import { Text } from "@/ui/Text";

/** Paste an invite link someone sent you (from WhatsApp, email…) to join their group. */
export default function JoinWithLink() {
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const go = () => {
    // Accept the whole link (https://…/join/TOKEN or splitly://join/TOKEN) or just the token.
    const token = link.trim().match(/join\/([A-Za-z0-9_-]+)/)?.[1] ?? (/^[A-Za-z0-9_-]{8,}$/.test(link.trim()) ? link.trim() : "");
    if (!token) return setError("That doesn't look like a Splitly invite link. It should end in /join/ followed by a code.");
    router.replace(`/join/${token}`);
  };
  return (
    <FormScreen title="Join with a link" footer={<Button title="Continue" onPress={go} disabled={!link.trim()} />}>
      <Text tone="muted">Paste the group invite link someone sent you.</Text>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="Invite link" value={link} onChangeText={(v) => { setLink(v); setError(""); }} autoCapitalize="none" autoCorrect={false}
             placeholder="https://…/join/…" onSubmitEditing={go} />
    </FormScreen>
  );
}
