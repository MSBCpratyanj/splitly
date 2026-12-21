import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "../theme";

/**
 * A solid strip behind the phone's status bar (clock, battery). Android draws apps edge to edge, so without it
 * scrolling content slides up underneath the status icons. Mounted once at the root, above every screen.
 */
export function StatusBarShield() {
  const c = useColors();
  const { top } = useSafeAreaInsets();
  if (!top) return null;
  return <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: top, backgroundColor: c.paper }} />;
}
