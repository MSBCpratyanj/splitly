import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps } from "react-native";
import { font, radius, useColors } from "../theme";
import { Text } from "./Text";

type Kind = "primary" | "secondary" | "accent" | "danger" | "link";

/**
 * primary = solid ink, accent = jade (settle up), secondary = outlined, danger = red outline,
 * link = coloured text. At least 48pt tall (40 when small) so they're easy to tap.
 */
export function Button({ title, kind = "primary", loading, disabled, icon, small, ...props }: Omit<PressableProps, "children"> & {
  title: string; kind?: Kind; loading?: boolean; icon?: ReactNode; small?: boolean;
}) {
  const c = useColors();
  const off = disabled || loading;
  const a11y = { accessibilityRole: "button" as const, accessibilityLabel: props.accessibilityLabel ?? title, accessibilityState: { disabled: !!off, busy: !!loading } };
  if (kind === "link") {
    return (
      <Pressable {...a11y} hitSlop={8} disabled={off} {...props} style={({ pressed }) => [{ opacity: off ? 0.5 : pressed ? 0.6 : 1, paddingVertical: 6 }]}>
        <Text variant="link" tone="link">{title}</Text>
      </Pressable>
    );
  }
  const bg = { primary: c.solid, accent: c.jade, secondary: "transparent", danger: "transparent" }[kind];
  const border = { primary: c.solid, accent: c.jade, secondary: c.line, danger: c.raspberry }[kind];
  const fg = { primary: c.onSolid, accent: "#ffffff", secondary: c.ink, danger: c.raspberry }[kind];
  return (
    <Pressable
      {...a11y}
      disabled={off}
      {...props}
      style={({ pressed }) => [styles.base, small && styles.small, { backgroundColor: bg, borderColor: border, opacity: off ? 0.5 : pressed ? 0.85 : 1 }]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.inner}>
          {icon}
          <Text style={{ color: fg, fontFamily: font.bodyBold, fontSize: small ? 14 : 16 }}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 50, borderRadius: radius.s, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 18 },
  small: { minHeight: 40, paddingHorizontal: 14 },
  inner: { flexDirection: "row", alignItems: "center", gap: 8 },
});
