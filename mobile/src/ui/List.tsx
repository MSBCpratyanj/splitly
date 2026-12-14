import { ChevronRight } from "lucide-react-native";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { mapSign, formatMap } from "../money";
import { radius, space, useColors } from "../theme";
import { Button } from "./Button";
import { Illustration, type ArtName } from "./Illustration";
import { Text } from "./Text";

/** White sheet that groups rows, with hairline separators between them. */
export function Card({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.sheet, borderColor: c.line }]}>{children}</View>;
}

/** A tappable list row: icon/avatar, title + subtitle, and something on the right (an amount, a chevron). */
export function Row({ left, title, subtitle, right, onPress, first, accessibilityLabel, titleLines = 1 }: {
  left?: ReactNode; title: string; subtitle?: ReactNode; right?: ReactNode; onPress?: () => void; first?: boolean; accessibilityLabel?: string; titleLines?: number;
}) {
  const c = useColors();
  const content = (
    <>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={titleLines} style={{ fontFamily: "AtkinsonHyperlegibleNext_700Bold" }}>{title}</Text>
        {subtitle ? (typeof subtitle === "string" ? <Text variant="small" tone="muted" numberOfLines={1}>{subtitle}</Text> : subtitle) : null}
      </View>
      {right}
      {onPress && !right ? <ChevronRight size={18} color={c.muted} /> : null}
    </>
  );
  const style = [styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.lineSoft }];
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} onPress={onPress}
               style={({ pressed }) => [style, pressed && { backgroundColor: c.lineSoft }]}>
      {content}
    </Pressable>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="heading" style={{ fontSize: 18 }} accessibilityRole="header">{children}</Text>
      {action}
    </View>
  );
}

/** Balance with direction in words, never colour alone. */
export function BalanceText({ balance, owedText = "owes you", align = "right" }: { balance: Record<string, string>; owedText?: string; align?: "left" | "right" }) {
  const sign = mapSign(balance);
  if (sign === 0) return <Text variant="small" tone="muted" style={{ textAlign: align }}>settled up</Text>;
  if (sign === 2) return <Text variant="small" style={{ textAlign: align }}>mixed currencies</Text>;
  return (
    <View style={{ alignItems: align === "right" ? "flex-end" : "flex-start" }}>
      <Text variant="small" tone={sign > 0 ? "good" : "error"}>{sign > 0 ? owedText : "you owe"}</Text>
      <Text tone={sign > 0 ? "good" : "error"} style={{ fontFamily: "BricolageGrotesque_700Bold", fontVariant: ["tabular-nums"] }}>{formatMap(balance)}</Text>
    </View>
  );
}

export function Empty({ title, body, action, art }: { title: string; body?: string; action?: ReactNode; art?: ArtName }) {
  const c = useColors();
  return (
    <View style={[styles.empty, { borderColor: c.line }, art && { borderStyle: "solid", borderWidth: 0 }]}>
      {art ? <Illustration name={art} size={150} /> : null}
      <Text variant="heading" style={{ fontSize: 18, textAlign: "center" }}>{title}</Text>
      {body ? <Text tone="muted" style={{ textAlign: "center" }}>{body}</Text> : null}
      {action}
    </View>
  );
}

export function Loading() {
  const c = useColors();
  return <View style={{ padding: space.xxl, alignItems: "center" }} accessibilityLabel="Loading"><ActivityIndicator color={c.ink} /></View>;
}

export function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={{ padding: space.xl, gap: space.m, alignItems: "center" }}>
      <Text tone="error" style={{ textAlign: "center" }}>{message}</Text>
      <Button kind="secondary" small title="Try again" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.m, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60 },
  section: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: space.s },
  empty: { borderWidth: 1, borderStyle: "dashed", borderRadius: radius.m, padding: space.xl, gap: space.s, alignItems: "center" },
});
