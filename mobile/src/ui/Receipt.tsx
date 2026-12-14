import * as ImagePicker from "expo-image-picker";
import { Camera, FileText, ImagePlus, Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Image, Platform, View } from "react-native";
import { api, API_URL, apiUpload, authHeaders, type PickedFile } from "../api";
import { radius, space, useColors } from "../theme";
import type { Expense } from "../types";
import { Button } from "./Button";
import { Text } from "./Text";

/** Ask for the camera or the gallery and return the picked photo, or null if cancelled. */
export async function pickPhoto(source: "camera" | "library", square = false): Promise<PickedFile | null | "denied"> {
  if (source === "camera") {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return "denied";
  }
  // Profile photos: cropped square and smaller (the server takes up to 2 MB). Receipts: whole photo, readable quality.
  const opts: ImagePicker.ImagePickerOptions = square ? { mediaTypes: ["images"], quality: 0.5, allowsEditing: true, aspect: [1, 1] } : { mediaTypes: ["images"], quality: 0.7 };
  const r = source === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  const type = a.mimeType ?? "image/jpeg";
  const ext = type.split("/")[1] ?? "jpeg";
  // Always give the file a name with the right extension: the server checks it.
  const base = (a.fileName ?? "").replace(/\.[^.]*$/, "") || (square ? "photo" : "receipt");
  return { uri: a.uri, name: `${base}.${ext}`, type };
}

/** Two buttons: take a photo, or choose one. The camera isn't offered in the web preview. */
export function PhotoButtons({ onPicked, onError, busy, square }: { onPicked: (f: PickedFile) => void; onError: (m: string) => void; busy?: boolean; square?: boolean }) {
  const c = useColors();
  const pick = async (s: "camera" | "library") => {
    try {
      const f = await pickPhoto(s, square);
      if (f === "denied") onError("Allow camera access in your phone's settings to take a photo.");
      else if (f) onPicked(f);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Could not open the photo picker.");
    }
  };
  return (
    <View style={{ flexDirection: "row", gap: space.s }}>
      {Platform.OS !== "web" && <View style={{ flex: 1 }}><Button kind="secondary" small title="Take photo" icon={<Camera size={17} color={c.ink} />} onPress={() => pick("camera")} disabled={busy} /></View>}
      <View style={{ flex: 1 }}><Button kind="secondary" small title="Choose photo" icon={<ImagePlus size={17} color={c.ink} />} onPress={() => pick("library")} disabled={busy} /></View>
    </View>
  );
}

/** The receipt on an expense: shows the photo, lets you replace or remove it. Receipts are private, so the image is loaded with your token. */
export function ReceiptSection({ expense, onChange, toast }: { expense: Expense; onChange: (e: Expense) => void; toast: (m: string) => void }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  const isPdf = expense.receipt_name.toLowerCase().endsWith(".pdf");
  const url = `${API_URL}/api/expenses/${expense.id}/receipt/`;

  useEffect(() => {
    let revoke: string | null = null;
    if (!expense.has_receipt || isPdf) return; // nothing to load; the screen doesn't show the image then
    (async () => {
      const headers = await authHeaders();
      if (Platform.OS === "web") {
        // <img> can't send the token, so fetch it and show a local copy.
        const res = await fetch(url, { headers });
        if (!res.ok) return;
        revoke = URL.createObjectURL(await res.blob());
        setSource({ uri: revoke });
      } else {
        setSource({ uri: `${url}?v=${encodeURIComponent(expense.updated_at)}`, headers });
      }
    })().catch(() => undefined);
    return () => { if (revoke) URL.revokeObjectURL(revoke); };
  }, [expense.id, expense.has_receipt, expense.updated_at, isPdf, url]);

  const upload = async (f: PickedFile) => {
    setBusy(true);
    try {
      onChange(await apiUpload<Expense>(`/expenses/${expense.id}/receipt/`, f));
      toast("Receipt attached");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not upload.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api(`/expenses/${expense.id}/receipt/`, { method: "DELETE" });
      onChange({ ...expense, has_receipt: false, receipt_name: "" });
      toast("Receipt removed");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not remove.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.s }}>
      {expense.has_receipt ? (
        isPdf ? (
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center", padding: space.m, borderRadius: radius.m, backgroundColor: c.sheet }}>
            <FileText size={22} color={c.ink} />
            <Text style={{ flex: 1 }} numberOfLines={1}>{expense.receipt_name} (PDF, open it on the website)</Text>
          </View>
        ) : source ? (
          <Image source={source} accessibilityLabel={`Receipt photo for ${expense.description}`} resizeMode="contain"
                 style={{ width: "100%", height: 320, borderRadius: radius.m, backgroundColor: c.sheet }} />
        ) : <Text variant="small" tone="muted">Loading receipt…</Text>
      ) : <Text variant="small" tone="muted">No receipt attached.</Text>}
      <PhotoButtons onPicked={upload} onError={toast} busy={busy} />
      {expense.has_receipt && <Button kind="link" title="Remove receipt" icon={<Trash2 size={16} color={c.link} />} onPress={remove} disabled={busy} />}
    </View>
  );
}
