import NetInfo, { useNetInfo } from "@react-native-community/netinfo";
import { WifiOff } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space } from "../theme";
import { Text } from "./Text";
import { useToast } from "./Toast";

/**
 * A strip at the top while the phone has no internet. Screens keep showing what they already loaded;
 * saving needs a connection. Says so again when the connection is back (screens refresh as you open them).
 */
export function OfflineBanner() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { isConnected } = useNetInfo();
  const wasOffline = useRef(false);

  useEffect(() => {
    if (isConnected === false) wasOffline.current = true;
    else if (isConnected && wasOffline.current) {
      wasOffline.current = false;
      toast("Back online");
    }
  }, [isConnected, toast]);

  if (isConnected !== false) return null; // null = not known yet: don't cry wolf
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite"
          style={{ position: "absolute", top: 0, left: 0, right: 0, paddingTop: insets.top + 6, paddingBottom: 8, paddingHorizontal: space.l,
                   backgroundColor: "#8a2b45", flexDirection: "row", alignItems: "center", gap: 10 }}>
      <WifiOff size={18} color="#ffffff" />
      <Text variant="small" style={{ color: "#ffffff", flex: 1 }}>You're offline. You can look around, but changes won't save until you're back online.</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Check the connection again" hitSlop={8} onPress={() => NetInfo.refresh()}>
        <Text variant="label" style={{ color: "#ffffff", textDecorationLine: "underline" }}>Retry</Text>
      </Pressable>
    </View>
  );
}
