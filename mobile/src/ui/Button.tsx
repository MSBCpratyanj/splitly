import { ActivityIndicator, Pressable, StyleSheet, type PressableProps } from "react-native";
import { font, radius, useColors } from "../theme";
import { Text } from "./Text";

/** primary = solid ink, secondary = outlined, link = coloured text (no underline). Minimum 48pt tall for easy tapping. */
export function Button({ title, kind = "primary", loading, disabled, ...props }: Omit<PressableProps, "children"> & { title: string; kind?: "primary" | "secondary" | "link"; loading?: boolean }) {
  const c = useColors();
  const off = disabled || loading;
  if (kind === "link") {
    return (
      <Pressable accessibilityRole="button" hitSlop={8} disabled={off} {...props} style={({ pressed }) => [{ opacity: off ? 0.5 : pressed ? 0.6 : 1, paddingVertical: 6 }]}>
        <Text variant="link" tone="link">{title}</Text>
      </Pressable>
    );
  }
  const primary = kind === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      {...props}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: primary ? c.solid : "transparent", borderColor: primary ? c.solid : c.line, opacity: off ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      {loading ? <ActivityIndicator color={primary ? c.onSolid : c.ink} /> : <Text style={{ color: primary ? c.onSolid : c.ink, fontFamily: font.bodyBold, fontSize: 16 }}>{title}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 50, borderRadius: radius.s, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 18 },
});
