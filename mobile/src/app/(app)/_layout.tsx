import { Stack } from "expo-router";
import { useEffect } from "react";
import { loadOwnCategories } from "@/ownCategories";
import { useColors } from "@/theme";

/** Signed-in app: the tab bar, plus detail screens and forms pushed on top. Forms slide up like sheets. */
export default function AppLayout() {
  const c = useColors();
  const modal = { presentation: "modal" as const, animation: "slide_from_bottom" as const };
  useEffect(() => { loadOwnCategories(); }, []); // names for your own categories, used in labels everywhere
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.paper } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="group/new" options={modal} />
      <Stack.Screen name="group/[id]/add-member" options={modal} />
      <Stack.Screen name="friend/new" options={modal} />
      <Stack.Screen name="expense/new" options={modal} />
      <Stack.Screen name="settle" options={modal} />
      <Stack.Screen name="profile/edit" options={modal} />
      <Stack.Screen name="profile/password" options={modal} />
      <Stack.Screen name="join/index" options={modal} />
      <Stack.Screen name="budget" options={modal} />
      <Stack.Screen name="categories" options={modal} />
      <Stack.Screen name="income/new" options={modal} />
    </Stack>
  );
}
