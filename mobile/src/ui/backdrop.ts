import { Platform, type ViewStyle } from "react-native";

/**
 * The dimmed layer behind dialogs and sheets: dark enough to separate them from the page in dark mode too,
 * and blurred where the platform can (the web preview; phones get the darker dim).
 */
export const backdrop: ViewStyle = {
  position: "absolute", top: 0, bottom: 0, left: 0, right: 0,
  backgroundColor: "rgba(6,10,12,0.72)",
  ...(Platform.OS === "web" ? ({ backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" } as ViewStyle) : null),
};

/** A raised card that stands out from the page in light and dark mode. */
export const raised = (sheet: string, line: string): ViewStyle => ({
  backgroundColor: sheet, borderWidth: 1, borderColor: line,
  shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 12,
});
