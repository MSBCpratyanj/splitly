import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { storage } from "./storage";

export type ThemePref = "system" | "light" | "dark";
const KEY = "splitly_theme";

const Ctx = createContext<{ pref: ThemePref; setPref: (p: ThemePref) => void; scheme: "light" | "dark" }>({
  pref: "system",
  setPref: () => undefined,
  scheme: "light",
});

/** Light / dark / follow the phone. Saved on the device. */
export function ThemePrefProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>("system");
  useEffect(() => {
    storage.get(KEY).then((v) => (v === "light" || v === "dark") && setPrefState(v));
  }, []);
  const setPref = (p: ThemePref) => {
    setPrefState(p);
    (p === "system" ? storage.remove(KEY) : storage.set(KEY, p)).catch(() => undefined);
  };
  const scheme = pref === "system" ? (system === "dark" ? "dark" : "light") : pref;
  return <Ctx.Provider value={{ pref, setPref, scheme }}>{children}</Ctx.Provider>;
}

export const useThemePref = () => useContext(Ctx);
