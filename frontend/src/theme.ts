export type ThemePref = "system" | "light" | "dark";

const KEY = "splitly_theme";
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

export function getThemePref(): ThemePref {
  const v = localStorage.getItem(KEY);
  return v === "light" || v === "dark" ? v : "system";
}

/** Put data-theme="light|dark" on <html>, following the system setting when the choice is "system". */
export function applyTheme(pref: ThemePref = getThemePref()) {
  const dark = pref === "dark" || (pref === "system" && media().matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function setThemePref(pref: ThemePref) {
  if (pref === "system") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, pref);
  applyTheme(pref);
}

/** Call once at start-up: applies the theme and follows system changes. */
export function initTheme() {
  applyTheme();
  media().addEventListener("change", () => getThemePref() === "system" && applyTheme("system"));
}
