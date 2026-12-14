import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { font, radius } from "../theme";
import { Text } from "./Text";

type Action = { label: string; run: () => void };
const Ctx = createContext<(message: string, action?: Action) => void>(() => undefined);

/** Short message at the bottom ("Deleted. Undo"), always dark so it stands out in both themes. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<{ id: number; message: string; action?: Action } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((message: string, action?: Action) => {
    if (timer.current) clearTimeout(timer.current);
    const id = Date.now();
    setToast({ id, message, action });
    timer.current = setTimeout(() => setToast((t) => (t?.id === id ? null : t)), action ? 7000 : 3500);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {toast && (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite"
              style={{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 80, backgroundColor: "#2b383c", borderRadius: radius.m,
                       paddingLeft: 16, paddingRight: 6, paddingVertical: 6, minHeight: 50, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ color: "#ffffff", flex: 1 }}>{toast.message}</Text>
          {toast.action && (
            <Pressable accessibilityRole="button" accessibilityLabel={toast.action.label} onPress={() => { toast.action!.run(); setToast(null); }}
                       style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
              <Text style={{ color: "#f4b421", fontFamily: font.bodyBold }}>{toast.action.label}</Text>
            </Pressable>
          )}
        </View>
      )}
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
