import { router } from "expo-router";
import { KeyRound, LogOut, Palette, UserPen, Bell, Info, LockKeyhole } from "lucide-react-native";
import { Alert, Platform, View } from "react-native";
import { useAuth } from "@/auth";
import { space, useColors } from "@/theme";
import { useThemePref } from "@/themePref";
import { Avatar } from "@/ui/Avatar";
import { useAppLock } from "@/lock";
import { Card, Row } from "@/ui/List";
import { TabPage } from "@/ui/TabPage";
import { Text } from "@/ui/Text";

export default function Profile() {
  const c = useColors();
  const { user, logout } = useAuth();
  const { pref } = useThemePref();
  const lock = useAppLock();
  const confirmLogout = () => {
    if (Platform.OS === "web") {
      if (globalThis.confirm?.("Log out of Splitly on this device?")) logout();
      return;
    }
    Alert.alert("Log out?", "You'll need to log in again on this phone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: logout },
    ]);
  };
  const icon = (I: typeof UserPen) => <I size={20} color={c.ink2} />;
  return (
    <TabPage title="You">
      <View style={{ alignItems: "center", gap: space.s, paddingVertical: space.s }}>
        <Avatar id={user!.id} name={user!.name} url={user!.avatar_url} size={80} />
        <Text variant="heading">{user!.name}</Text>
        <Text tone="muted">{user!.email}</Text>
      </View>
      <Card>
        <Row first left={icon(UserPen)} title="Edit profile" subtitle={`Photo, name, currency (${user!.default_currency}), UPI ID`} onPress={() => router.push("/profile/edit")} />
        <Row left={icon(KeyRound)} title={user!.has_password ? "Change password" : "Set a password"} onPress={() => router.push("/profile/password")} />
        <Row left={icon(Bell)} title="Notifications" subtitle={user!.email_notifications ? "Emails on" : "Emails off"} onPress={() => router.push("/profile/notifications")} />
        <Row left={icon(LockKeyhole)} title="App lock" subtitle={lock.enabled ? "On" : "Off"} onPress={() => router.push("/profile/lock")} />
        <Row left={icon(Palette)} title="Appearance" subtitle={pref === "system" ? "Match my phone" : pref === "dark" ? "Dark" : "Light"} onPress={() => router.push("/profile/appearance")} />
        <Row left={icon(Info)} title="About Splitly" subtitle="Version, your data, source code" onPress={() => router.push("/profile/about")} />
      </Card>
      <Card>
        <Row first left={<LogOut size={20} color={c.raspberry} />} title="Log out" onPress={confirmLogout} right={<View />} />
      </Card>
      <Text variant="small" tone="muted" style={{ textAlign: "center" }}>Splitly mobile, early version</Text>
    </TabPage>
  );
}
