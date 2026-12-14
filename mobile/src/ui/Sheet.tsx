import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, space, useColors } from "../theme";
import { Button } from "./Button";
import { Text } from "./Text";

/** Bottom sheet for pickers (who paid, category, currency). Tap outside or Done to close. */
export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    // Web preview: no slide animation (react-native-web hides the modal only when the animation ends, which can stall).
    <Modal visible={visible} transparent animationType={Platform.OS === "web" ? "none" : "slide"} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "rgba(10,16,18,0.5)" }} />
        <View style={{ backgroundColor: c.paper, borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, maxHeight: "85%", paddingBottom: insets.bottom + space.m }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: space.l, paddingBottom: space.s }}>
            <Text variant="heading" accessibilityRole="header">{title}</Text>
            <Button kind="link" title="Done" onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: space.l, paddingBottom: space.l, gap: space.s }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
