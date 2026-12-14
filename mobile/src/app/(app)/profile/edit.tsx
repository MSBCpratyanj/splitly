import { goBack } from "@/nav";
import { useState } from "react";
import { api } from "@/api";
import { useAuth } from "@/auth";
import { CURRENCIES, type Me } from "@/types";
import { Button } from "@/ui/Button";
import { Choice, PickerField } from "@/ui/Fields";
import { FormScreen } from "@/ui/Form";
import { Input } from "@/ui/Input";
import { Notice } from "@/ui/Screen";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

export default function EditProfile() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user!.name);
  const [currency, setCurrency] = useState(user!.default_currency);
  const [upi, setUpi] = useState(user!.upi_id ?? "");
  const [sheet, setSheet] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim()) return setError("Enter your name.");
    setBusy(true);
    setError("");
    try {
      setUser(await api<Me>("/auth/me/", { method: "PATCH", body: { name: name.trim(), default_currency: currency, upi_id: upi.trim() } }));
      toast("Profile saved");
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
      setBusy(false);
    }
  };
  return (
    <FormScreen title="Edit profile" footer={<Button title="Save" onPress={save} loading={busy} />}>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Input label="Name" value={name} onChangeText={setName} autoCapitalize="words" />
      <Input label="Email" value={user!.email} editable={false} hint="Your email can't be changed here yet." />
      <PickerField label="Default currency" value={currency} onPress={() => setSheet(true)} />
      <Text variant="small" tone="muted">Used for new expenses and for totals across currencies.</Text>
      <Input label="Your UPI ID (optional)" value={upi} onChangeText={setUpi} placeholder="name@okbank"
             hint="Lets friends who owe you pay with any UPI app. Only friends and group members see it." />
      <Text variant="small" tone="muted">Profile photo: coming soon in the app. You can set one on the website.</Text>
      <Sheet visible={sheet} title="Default currency" onClose={() => setSheet(false)}>
        {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((cur) => (
          <Choice key={cur} label={cur} selected={cur === currency} onPress={() => { setCurrency(cur); setSheet(false); }} />
        ))}
      </Sheet>
    </FormScreen>
  );
}
