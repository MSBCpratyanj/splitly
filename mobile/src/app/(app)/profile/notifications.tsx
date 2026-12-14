import { useState } from "react";
import { ScrollView, Switch, View } from "react-native";
import { api } from "@/api";
import { useAuth } from "@/auth";
import { radius, space, useColors } from "@/theme";
import type { Me } from "@/types";
import { Header } from "@/ui/Header";
import { Notice } from "@/ui/Screen";
import { Text } from "@/ui/Text";

/** Which emails Splitly sends you. (Phone push notifications need the installed app build; see the TODO.) */
export default function NotificationSettings() {
  const c = useColors();
  const { user, setUser } = useAuth();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const toggle = async (on: boolean) => {
    setBusy(true);
    setError("");
    try {
      setUser(await api<Me>("/auth/me/notifications/", { method: "PATCH", body: { email_notifications: on } }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="Notifications" />
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l }}>
        {error ? <Notice kind="error">{error}</Notice> : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.m, padding: space.m, borderRadius: radius.m, backgroundColor: c.sheet, borderWidth: 0.5, borderColor: c.line }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="label">Email me about activity</Text>
            <Text variant="small" tone="muted">When someone adds an expense with you, records a payment or comments.</Text>
          </View>
          <Switch value={user!.email_notifications} onValueChange={toggle} disabled={busy} accessibilityLabel="Email me about activity"
                  trackColor={{ true: c.jade, false: c.line }} thumbColor="#ffffff" />
        </View>
        <Text variant="small" tone="muted">
          Some emails always go out, because you asked for them or they protect your account: password resets, sign-in links, invites,
          reminders a friend sends you, and bill reminders for groups you're in.
        </Text>
      </ScrollView>
    </View>
  );
}
