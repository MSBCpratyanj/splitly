import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { FileUp } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiUpload } from "@/api";
import { useAuth } from "@/auth";
import { useApi } from "@/hooks";
import { space, useColors } from "@/theme";
import { CURRENCIES, type StatementImport } from "@/types";
import { Button } from "@/ui/Button";
import { Choice, PickerField } from "@/ui/Fields";
import { Header } from "@/ui/Header";
import { Card, Row, SectionTitle } from "@/ui/List";
import { Notice } from "@/ui/Screen";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";

/** Import a bank or card statement (CSV). Nothing is saved until you've reviewed every line. */
export default function ImportStatement() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const past = useApi<StatementImport[]>("/imports/");
  const [currency, setCurrency] = useState(user?.default_currency || "INR");
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pick = async () => {
    setError("");
    const r = await DocumentPicker.getDocumentAsync({
      type: ["text/csv", "text/comma-separated-values", "text/plain", "application/vnd.ms-excel", "application/octet-stream"],
      copyToCacheDirectory: true,
    });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    if (!/\.(csv|txt)$/i.test(a.name)) return setError("Choose a CSV file. In your bank's app, download the statement as CSV (sometimes called Excel/CSV).");
    setBusy(true);
    try {
      const data = await apiUpload<StatementImport>("/imports/", { uri: a.uri, name: a.name, type: a.mimeType ?? "text/csv" }, { currency });
      router.replace(`/import/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
      setBusy(false);
    }
  };

  const steps = [
    "In your bank's app or website, download your statement as CSV (sometimes called Excel/CSV or \"delimited\").",
    "Choose it here. Splitly finds the columns, cleans up names like \"UPI/…/ZOMATO/…\", and guesses categories.",
    "Review each line: keep it as personal, split it with friends, or skip it. Then add.",
  ];
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="Import a statement" />
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l, paddingBottom: insets.bottom + space.xxl }}>
        <Text tone="muted">Add your bank or card spending without typing it in. You check every line before anything is saved.</Text>
        <View style={{ gap: space.s }}>
          {steps.map((s, i) => (
            <View key={i} style={{ flexDirection: "row", gap: space.s }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.marigold, alignItems: "center", justifyContent: "center" }}>
                <Text variant="label" style={{ color: "#1e2b2f" }}>{i + 1}</Text>
              </View>
              <Text style={{ flex: 1 }}>{s}</Text>
            </View>
          ))}
        </View>
        {error ? <Notice kind="error">{error}</Notice> : null}
        <PickerField label="Statement currency" value={currency} onPress={() => setSheet(true)} />
        <Button title={busy ? "Reading…" : "Choose CSV file"} icon={<FileUp size={18} color={c.onSolid} />} onPress={pick} loading={busy} />
        <Text variant="small" tone="muted">CSV up to 2 MB. PDF statements aren't supported yet. The file is read on the Splitly server and only the transactions are kept; nothing is shared.</Text>

        {past.data && past.data.length > 0 && (
          <>
            <SectionTitle>Earlier imports</SectionTitle>
            <Card>
              {past.data.map((p, i) => (
                <Row key={p.id} first={i === 0} title={p.filename} subtitle={new Date(p.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                     onPress={() => router.push(`/import/${p.id}`)}
                     right={<Text variant="small" tone={p.counts.pending ? "error" : "muted"}>{p.counts.pending ? `${p.counts.pending} to review` : "Done"}</Text>} />
              ))}
            </Card>
          </>
        )}
      </ScrollView>
      <Sheet visible={sheet} title="Statement currency" onClose={() => setSheet(false)}>
        {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((cur) => (
          <Choice key={cur} label={cur} selected={cur === currency} onPress={() => { setCurrency(cur); setSheet(false); }} />
        ))}
      </Sheet>
    </View>
  );
}
