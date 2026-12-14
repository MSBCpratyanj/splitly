/** Same palette and type as the website (frontend/DESIGN.md), light and dark. */
import { useThemePref } from "./themePref";

export const light = {
  ink: "#1e2b2f", ink2: "#33444a", paper: "#f3f5f2", sheet: "#ffffff", line: "#dde3de", lineSoft: "#eaeeea",
  muted: "#5c6b66", solid: "#1e2b2f", onSolid: "#ffffff", jade: "#16775a", raspberry: "#b8264f", marigold: "#f4b421",
  link: "#8a5500", raspberrySoft: "#f8e3ea", jadeSoft: "#e1f0ea", inputBg: "#ffffff",
};
export const dark: typeof light = {
  ink: "#e6edea", ink2: "#c3cfca", paper: "#11181a", sheet: "#1b2427", line: "#2f3c40", lineSoft: "#253135",
  muted: "#98a8a2", solid: "#e6edea", onSolid: "#11181a", jade: "#3fbf8f", raspberry: "#f2738f", marigold: "#f4b421",
  link: "#f4b421", raspberrySoft: "#3d1b25", jadeSoft: "#173a2f", inputBg: "#1b2427",
};
export type Colors = typeof light;

export const useColors = (): Colors => (useThemePref().scheme === "dark" ? dark : light);

export const font = {
  display: "BricolageGrotesque_700Bold",
  displayMedium: "BricolageGrotesque_600SemiBold",
  body: "AtkinsonHyperlegibleNext_400Regular",
  bodyMedium: "AtkinsonHyperlegibleNext_500Medium",
  bodyBold: "AtkinsonHyperlegibleNext_700Bold",
};
export const radius = { s: 8, m: 12, l: 18 };
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 };
