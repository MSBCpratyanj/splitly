import { View } from "react-native";
import { useAuth } from "@/auth";
import { Button } from "@/ui/Button";
import { Brand, Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

/** Placeholder home. The real Dashboard, tabs and everything else are listed in TODO.md (Mobile app, phase 2). */
export default function Home() {
  const { user, logout } = useAuth();
  return (
    <Screen>
      <Brand />
      <View style={{ gap: 6 }}>
        <Text variant="title">Hi {user?.name.split(" ")[0]}</Text>
        <Text tone="muted">You're logged in as {user?.email}. The rest of the app is being built; see TODO.md for the screen list.</Text>
      </View>
      <Button kind="secondary" title="Log out" onPress={logout} />
    </Screen>
  );
}
