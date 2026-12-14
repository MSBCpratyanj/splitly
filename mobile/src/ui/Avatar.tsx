import { useState } from "react";
import { Image, View } from "react-native";
import { API_URL } from "../api";
import { font } from "../theme";
import { Text } from "./Text";

const TINTS = [["#e1f0ea", "#135e48"], ["#fdf1d3", "#6f4c00"], ["#e4e8f6", "#2f3f78"], ["#f8e3ea", "#8c1d3d"], ["#e9e4f3", "#4b3477"], ["#e3eef2", "#20505e"]];

export function initials(name: string) {
  const parts = name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Photo if the person uploaded one, else initials in a tint picked from their id (same as the website). */
export function Avatar({ id, name, url, size = 40 }: { id: number; name: string; url?: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  const [bg, fg] = TINTS[id % TINTS.length];
  if (url && !broken) {
    return <Image source={{ uri: url.startsWith("http") ? url : `${API_URL}${url}` }} onError={() => setBroken(true)}
                  style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityIgnoresInvertColors />;
  }
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: fg, fontFamily: font.display, fontSize: size * 0.36 }}>{initials(name)}</Text>
    </View>
  );
}
