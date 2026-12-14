import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Check, ChevronDown } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";
import { radius, useColors } from "../theme";
import { Input } from "./Input";
import { Sheet } from "./Sheet";
import { Text } from "./Text";

const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromISO = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : new Date();
};

/** A field that looks like an input and opens a picker when tapped. */
export function PickerField({ label, value, onPress, spoken }: { label: string; value: ReactNode; onPress: () => void; spoken?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6, flex: 1 }}>
      <Text variant="label" tone="muted">{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${typeof value === "string" ? value : spoken ?? ""}`} onPress={onPress}
                 style={{ minHeight: 50, borderWidth: 1, borderColor: c.line, borderRadius: radius.s, backgroundColor: c.inputBg, paddingHorizontal: 14,
                          flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        {typeof value === "string" ? <Text numberOfLines={1} style={{ flex: 1 }}>{value}</Text> : value}
        <ChevronDown size={18} color={c.muted} />
      </Pressable>
    </View>
  );
}

/** Date as YYYY-MM-DD. Android: system date dialog. iPhone: calendar in a sheet. Web preview: typed. */
export function DateField({ label = "Date", value, onChange }: { label?: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const pretty = fromISO(value).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  if (Platform.OS === "web") return <Input label={`${label} (YYYY-MM-DD)`} value={value} onChangeText={onChange} />;
  if (Platform.OS === "android") {
    return <PickerField label={label} value={pretty} onPress={() => DateTimePickerAndroid.open({
      value: fromISO(value), mode: "date", onChange: (e, d) => e.type === "set" && d && onChange(toISO(d)),
    })} />;
  }
  return (
    <>
      <PickerField label={label} value={pretty} onPress={() => setOpen(true)} />
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        <DateTimePicker value={fromISO(value)} mode="date" display="inline" onChange={(_, d) => d && onChange(toISO(d))} />
      </Sheet>
    </>
  );
}

/** One choice in a picker sheet, with a tick on the selected one. */
export function Choice({ label, detail, selected, onPress, left }: { label: string; detail?: string; selected?: boolean; onPress: () => void; left?: ReactNode }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: !!selected }} accessibilityLabel={label} onPress={onPress}
               style={({ pressed }) => ({ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, borderRadius: radius.s,
                                          backgroundColor: selected ? c.lineSoft : pressed ? c.lineSoft : "transparent" })}>
      {left}
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: selected ? "AtkinsonHyperlegibleNext_700Bold" : "AtkinsonHyperlegibleNext_400Regular" }}>{label}</Text>
        {detail ? <Text variant="small" tone="muted">{detail}</Text> : null}
      </View>
      {selected ? <Check size={20} color={c.ink} /> : null}
    </Pressable>
  );
}

export const todayISO = () => toISO(new Date());
