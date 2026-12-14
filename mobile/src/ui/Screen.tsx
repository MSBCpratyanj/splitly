import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space, useColors } from "../theme";
import { Text } from "./Text";

/** Page frame for forms: safe areas, keyboard avoidance, scrolls when the keyboard covers the fields. */
export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const body = { paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.xl, gap: space.l, flexGrow: 1 };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.paper }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {scroll ? (
        <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
      ) : (
        <View style={[{ flex: 1 }, body]}>{children}</View>
      )}
    </KeyboardAvoidingView>
  );
}

/** The Splitly mark: a bill torn in two, as on the website. */
export function Brand({ size = 44 }: { size?: number }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: c.marigold, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: "#1e2b2f", fontSize: size * 0.5, fontFamily: "BricolageGrotesque_700Bold" }}>S</Text>
      </View>
      <Text style={{ fontSize: size * 0.75, lineHeight: size, fontFamily: "BricolageGrotesque_700Bold" }}>Splitly</Text>
    </View>
  );
}

/** Message box for errors and confirmations (announced by screen readers). */
export function Notice({ kind, children }: { kind: "error" | "good"; children: ReactNode }) {
  const c = useColors();
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{ backgroundColor: kind === "error" ? c.raspberrySoft : c.jadeSoft, borderRadius: 10, padding: 12 }}
    >
      <Text variant="small" tone={kind === "error" ? "error" : "good"}>{children}</Text>
    </View>
  );
}
