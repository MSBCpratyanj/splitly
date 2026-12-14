import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space, useColors } from "../theme";
import { Header } from "./Header";

/** A form screen: close button + title at the top, fields that scroll above the keyboard, and a fixed button bar. */
export function FormScreen({ title, children, footer }: { title: string; children: ReactNode; footer: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.paper }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Header title={title} close />
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      <View style={{ padding: space.l, paddingBottom: insets.bottom + space.m, borderTopWidth: 0.5, borderTopColor: c.line, backgroundColor: c.paper, gap: space.s }}>
        {footer}
      </View>
    </KeyboardAvoidingView>
  );
}
