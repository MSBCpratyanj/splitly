import { View } from "react-native";
import { space, useColors } from "@/theme";
import { useThemePref, type ThemePref } from "@/themePref";
import { Choice } from "@/ui/Fields";
import { Header } from "@/ui/Header";
import { Text } from "@/ui/Text";

const OPTIONS: { value: ThemePref; label: string; detail: string }[] = [
  { value: "system", label: "Match my phone", detail: "Light or dark, following your phone's setting" },
  { value: "light", label: "Light", detail: "Always light" },
  { value: "dark", label: "Dark", detail: "Always dark" },
];

export default function Appearance() {
  const c = useColors();
  const { pref, setPref } = useThemePref();
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="Appearance" />
      <View style={{ padding: space.l, gap: space.s }} accessibilityRole="radiogroup">
        {OPTIONS.map((o) => <Choice key={o.value} label={o.label} detail={o.detail} selected={pref === o.value} onPress={() => setPref(o.value)} />)}
        <Text variant="small" tone="muted" style={{ marginTop: space.m }}>Saved on this phone only.</Text>
      </View>
    </View>
  );
}
