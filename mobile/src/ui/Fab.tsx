import { Plus } from "lucide-react-native";
import { Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { font, useColors } from "../theme";
import { Text } from "./Text";

/** Floating "Add expense" button, bottom right, above the tab bar. */
export function Fab({ label = "Add expense", onPress, bottom = 16 }: { label?: string; onPress: () => void; bottom?: number }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
               style={({ pressed }) => ({ position: "absolute", right: 16, bottom: bottom + (bottom === 16 ? insets.bottom : 0), flexDirection: "row", alignItems: "center", gap: 8,
                                          backgroundColor: c.solid, borderRadius: 99, paddingHorizontal: 20, height: 54, opacity: pressed ? 0.9 : 1,
                                          shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 })}>
      <Plus size={20} color={c.onSolid} />
      <Text style={{ color: c.onSolid, fontFamily: font.bodyBold }}>{label}</Text>
    </Pressable>
  );
}
