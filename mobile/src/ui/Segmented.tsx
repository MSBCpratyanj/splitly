import { Pressable, ScrollView, View } from "react-native";
import { font, useColors } from "../theme";
import { Text } from "./Text";

/** Pill tabs, e.g. Expenses / Balances, or the split types. Scrolls sideways when there are many. */
export function Segmented<T extends string>({ options, value, onChange, scroll }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; scroll?: boolean }) {
  const c = useColors();
  const pills = options.map((o) => {
    const on = o.value === value;
    return (
      <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={o.label} onPress={() => onChange(o.value)}
                 style={{ paddingHorizontal: 14, minHeight: 38, justifyContent: "center", borderRadius: 99, borderWidth: 1,
                          backgroundColor: on ? c.solid : c.sheet, borderColor: on ? c.solid : c.line }}>
        <Text style={{ color: on ? c.onSolid : c.ink2, fontFamily: on ? font.bodyBold : font.body, fontSize: 14.5 }}>{o.label}</Text>
      </Pressable>
    );
  });
  return scroll ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="tablist">{pills}</ScrollView>
  ) : (
    <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }} accessibilityRole="tablist">{pills}</View>
  );
}
