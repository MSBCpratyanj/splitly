import * as LocalAuthentication from "expo-local-authentication";
import { LockKeyhole } from "lucide-react-native";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "./auth";
import { storage } from "./storage";
import { space, useColors } from "./theme";
import { Button } from "./ui/Button";
import { Brand } from "./ui/Screen";
import { Text } from "./ui/Text";

const KEY = "splitly_app_lock";
/** How long the app can be in the background before it asks again. */
const GRACE_MS = 30_000;

type LockState = { enabled: boolean; supported: boolean; setEnabled: (on: boolean) => Promise<string | null> };
const Ctx = createContext<LockState>({ enabled: false, supported: false, setEnabled: async () => null });
export const useAppLock = () => useContext(Ctx);

/** Ask for fingerprint, face or the phone's own PIN. Returns null on success, or a message. */
async function unlock(prompt: string): Promise<string | null> {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: prompt, cancelLabel: "Cancel", disableDeviceFallback: false });
  if (r.success) return null;
  return r.error === "user_cancel" || r.error === "system_cancel" || r.error === "app_cancel" ? "" : "Couldn't confirm it's you. Try again.";
}

/**
 * App lock: when on, Splitly asks for fingerprint / face / phone PIN when it opens and after 30 seconds in the background.
 * It uses the phone's own lock, so Splitly never sees or stores a PIN. Not available in the web preview.
 */
export function AppLockProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [enabled, setEnabledState] = useState(false);
  const [supported, setSupported] = useState(false);
  const [locked, setLocked] = useState(false);
  const [ready, setReady] = useState(Platform.OS === "web");
  const leftAt = useRef<number | null>(null);

  useEffect(() => {
    if (Platform.OS === "web") return;
    (async () => {
      // Any phone lock counts: a PIN or pattern is enough, fingerprint/face is a bonus.
      const level = await LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE);
      setSupported(level !== LocalAuthentication.SecurityLevel.NONE);
      const on = (await storage.get(KEY)) === "1";
      setEnabledState(on);
      setLocked(on);
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") leftAt.current = Date.now();
      if (s === "active" && leftAt.current && Date.now() - leftAt.current > GRACE_MS) setLocked(true);
      if (s === "active") leftAt.current = null;
    });
    return () => sub.remove();
  }, [enabled]);

  const setEnabled = useCallback(async (on: boolean) => {
    if (on) {
      // Check it works before turning it on, so nobody locks themselves out.
      const err = await unlock("Confirm to turn on app lock");
      if (err !== null) return err || "App lock wasn't turned on.";
    }
    await storage.set(KEY, on ? "1" : "0");
    setEnabledState(on);
    return null;
  }, []);

  if (!ready) return null;
  return (
    <Ctx.Provider value={{ enabled, supported, setEnabled }}>
      {children}
      {/* Only lock a signed-in app: the login screens have nothing private on them. */}
      {locked && enabled && user && <LockScreen onUnlocked={() => setLocked(false)} />}
    </Ctx.Provider>
  );
}

function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [msg, setMsg] = useState("");
  const tryUnlock = useCallback(async () => {
    setMsg("");
    const err = await unlock("Unlock Splitly");
    if (err === null) onUnlocked();
    else setMsg(err);
  }, [onUnlocked]);
  // Ask straight away when the lock screen appears.
  useEffect(() => {
    unlock("Unlock Splitly").then((err) => (err === null ? onUnlocked() : setMsg(err))).catch(() => undefined);
  }, [onUnlocked]);
  return (
    <View accessibilityViewIsModal style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.paper,
                                            paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.xl, justifyContent: "space-between" }}>
      <Brand />
      <View style={{ alignItems: "center", gap: space.m }}>
        <LockKeyhole size={48} color={c.ink} />
        <Text variant="title" style={{ textAlign: "center" }}>Splitly is locked</Text>
        <Text tone="muted" style={{ textAlign: "center" }}>Use your fingerprint, face or phone PIN to open it.</Text>
        {msg ? <Text tone="error" style={{ textAlign: "center" }}>{msg}</Text> : null}
      </View>
      <Button title="Unlock" onPress={tryUnlock} />
    </View>
  );
}
