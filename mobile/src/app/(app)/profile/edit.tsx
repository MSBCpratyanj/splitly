import { goBack } from "@/nav";
import { useState } from "react";
import { View } from "react-native";
import { api, apiUpload, type PickedFile } from "@/api";
import { space } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { PhotoButtons } from "@/ui/Receipt";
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
  const [photoBusy, setPhotoBusy] = useState(false);
  const setPhoto = async (f: PickedFile | null) => {
    setPhotoBusy(true);
    setError("");
    try {
      if (f) setUser(await apiUpload<Me>("/auth/me/avatar/", f));
      else setUser(await api<Me>("/auth/me/avatar/", { method: "DELETE" }));
      toast(f ? "Photo updated" : "Photo removed");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change the photo.");
    } finally {
      setPhotoBusy(false);
    }
  };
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
      <View style={{ alignItems: "center", gap: space.s }}>
        <Avatar id={user!.id} name={user!.name} url={user!.avatar_url} size={84} />
        <View style={{ alignSelf: "stretch" }}><PhotoButtons square onPicked={setPhoto} onError={setError} busy={photoBusy} /></View>
        {user!.avatar_url && <Button kind="link" small title="Remove photo" onPress={() => setPhoto(null)} disabled={photoBusy} />}
        <Text variant="small" tone="muted">JPG, PNG or WEBP, up to 2 MB. Friends see it next to your name.</Text>
      </View>
      <Sheet visible={sheet} title="Default currency" onClose={() => setSheet(false)}>
        {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((cur) => (
          <Choice key={cur} label={cur} selected={cur === currency} onPress={() => { setCurrency(cur); setSheet(false); }} />
        ))}
      </Sheet>
    </FormScreen>
  );
}
