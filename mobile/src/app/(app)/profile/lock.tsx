import { useState } from "react";
import { Platform, ScrollView, Switch, View } from "react-native";
import { useAppLock } from "@/lock";
import { radius, space, useColors } from "@/theme";
import { Header } from "@/ui/Header";
import { Notice } from "@/ui/Screen";
import { Text } from "@/ui/Text";

/** Turn app lock on or off. */
export default function AppLockSettings() {
  const c = useColors();
  const { enabled, supported, setEnabled } = useAppLock();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const toggle = async (on: boolean) => {
    setBusy(true);
    setError((await setEnabled(on)) ?? "");
    setBusy(false);
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="App lock" />
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l }}>
        {Platform.OS === "web" ? (
          <Notice kind="error">App lock works in the phone app, not in the web preview.</Notice>
        ) : !supported ? (
          <Notice kind="error">Set a screen lock on your phone first (PIN, pattern, fingerprint or face), then come back here.</Notice>
        ) : null}
        {error ? <Notice kind="error">{error}</Notice> : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.m, padding: space.m, borderRadius: radius.m, backgroundColor: c.sheet, borderWidth: 0.5, borderColor: c.line }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="label">Lock Splitly</Text>
            <Text variant="small" tone="muted">Ask for your fingerprint, face or phone PIN when Splitly opens, and after 30 seconds away.</Text>
          </View>
          <Switch value={enabled} onValueChange={toggle} disabled={busy || !supported || Platform.OS === "web"} accessibilityLabel="Lock Splitly"
                  trackColor={{ true: c.jade, false: c.line }} thumbColor="#ffffff" />
        </View>
        <Text variant="small" tone="muted">Splitly uses your phone's own lock. It never sees or stores your PIN or fingerprint.</Text>
      </ScrollView>
    </View>
  );
}
