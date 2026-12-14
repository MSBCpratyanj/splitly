import { router } from "expo-router";
import { ArrowLeft, X } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space, useColors } from "../theme";
import { Text } from "./Text";

/** Top bar for pushed screens: back (or close, for forms), a title, and an optional action on the right. */
export function Header({ title, close, right }: { title: string; close?: boolean; right?: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const Icon = close ? X : ArrowLeft;
  return (
    <View style={{ paddingTop: insets.top + space.s, paddingBottom: space.s, paddingHorizontal: space.s, backgroundColor: c.paper,
                   flexDirection: "row", alignItems: "center", gap: space.s, borderBottomWidth: 0.5, borderBottomColor: c.line }}>
      <Pressable accessibilityRole="button" accessibilityLabel={close ? "Close" : "Back"} hitSlop={8}
                 onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
                 style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <Icon size={22} color={c.ink} />
      </Pressable>
      <Text variant="heading" numberOfLines={1} style={{ flex: 1, fontSize: 19 }} accessibilityRole="header">{title}</Text>
      <View style={{ minWidth: 44, alignItems: "flex-end" }}>{right}</View>
    </View>
  );
}
