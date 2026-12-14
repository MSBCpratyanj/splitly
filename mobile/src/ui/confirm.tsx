import { useEffect, useState } from "react";
import { Alert, Modal, Platform, Pressable, View } from "react-native";
import { radius, space, useColors } from "../theme";
import { backdrop, raised } from "./backdrop";
import { Button } from "./Button";
import { Text } from "./Text";

type Ask = { title: string; message: string; ok: string; destructive: boolean; resolve: (yes: boolean) => void };
let show: ((a: Ask) => void) | null = null;

/**
 * Ask before something that can't be undone. Resolves true if the person confirmed.
 * Phones use the system alert. The web preview uses our own dialog: browser confirm() boxes
 * can be blocked (they were in the desktop app's preview pane), which silently cancelled everything.
 */
export function confirm(title: string, message: string, ok = "OK", destructive = true): Promise<boolean> {
  if (Platform.OS !== "web") {
    return new Promise((resolve) => {
      Alert.alert(title, message, [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: ok, style: destructive ? "destructive" : "default", onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) });
    });
  }
  return new Promise((resolve) => (show ? show({ title, message, ok, destructive, resolve }) : resolve(false)));
}

/** Mount once near the root: draws the web confirm dialog. */
export function ConfirmHost() {
  const c = useColors();
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => {
    show = setAsk;
    return () => { show = null; };
  }, []);
  if (!ask) return null;
  const answer = (yes: boolean) => {
    ask.resolve(yes);
    setAsk(null);
  };
  return (
    <Modal transparent visible animationType="none" onRequestClose={() => answer(false)}>
      <View style={{ flex: 1, justifyContent: "center", padding: space.xl }}>
        <Pressable accessibilityLabel="Cancel" onPress={() => answer(false)} style={backdrop} />
        <View accessibilityRole="alert" style={[raised(c.sheet, c.line), { borderRadius: radius.l, padding: space.l, gap: space.m, width: "100%", maxWidth: 420, alignSelf: "center" }]}>
          <Text variant="heading" accessibilityRole="header">{ask.title}</Text>
          {ask.message ? <Text tone="muted">{ask.message}</Text> : null}
          <View style={{ flexDirection: "row", gap: space.s, justifyContent: "flex-end" }}>
            <Button kind="secondary" small title="Cancel" onPress={() => answer(false)} />
            <Button kind={ask.destructive ? "danger" : "primary"} small title={ask.ok} onPress={() => answer(true)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
