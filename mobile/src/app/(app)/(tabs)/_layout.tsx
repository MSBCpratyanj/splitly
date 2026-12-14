import { Tabs } from "expo-router";
import { Bell, House, User, Users, UsersRound } from "lucide-react-native";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/api";
import { font, useColors } from "@/theme";

export default function TabsLayout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [unread, setUnread] = useState(0);
  // Refresh the Activity badge whenever the tab bar comes back into view.
  useFocusEffect(useCallback(() => {
    api<{ unread: number }>("/notifications/").then((r) => setUnread(r.unread)).catch(() => undefined);
  }, []));

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.ink,
        tabBarInactiveTintColor: c.muted,
        // Room for the icon + label: the label font is taller than the default bar allows.
        tabBarStyle: { backgroundColor: c.sheet, borderTopColor: c.line, height: 62 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 6 },
        tabBarLabelStyle: { fontFamily: font.bodyMedium, fontSize: 11.5, lineHeight: 15 },
        sceneStyle: { backgroundColor: c.paper },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: ({ color, size }) => <House color={color} size={size} /> }} />
      <Tabs.Screen name="groups" options={{ title: "Groups", tabBarIcon: ({ color, size }) => <UsersRound color={color} size={size} /> }} />
      <Tabs.Screen name="friends" options={{ title: "Friends", tabBarIcon: ({ color, size }) => <Users color={color} size={size} /> }} />
      <Tabs.Screen
        name="activity"
        options={{
          title: "Activity",
          tabBarIcon: ({ color, size }) => <Bell color={color} size={size} />,
          tabBarBadge: unread ? (unread > 9 ? "9+" : unread) : undefined,
          tabBarBadgeStyle: { backgroundColor: c.marigold, color: "#1e2b2f", fontFamily: font.bodyBold },
        }}
        listeners={{ focus: () => setUnread(0) }}
      />
      <Tabs.Screen name="profile" options={{ title: "You", tabBarIcon: ({ color, size }) => <User color={color} size={size} /> }} />
    </Tabs>
  );
}
