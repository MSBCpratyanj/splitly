import { Text as RNText, type TextProps } from "react-native";
import { font, useColors } from "../theme";

type Variant = "title" | "heading" | "body" | "small" | "label" | "link";

const sizes: Record<Variant, { fontSize: number; lineHeight: number }> = {
  title: { fontSize: 30, lineHeight: 34 },
  heading: { fontSize: 20, lineHeight: 26 },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 13.5, lineHeight: 19 },
  label: { fontSize: 13.5, lineHeight: 18 },
  link: { fontSize: 15, lineHeight: 22 },
};

/** Themed text. `tone` picks a colour from the palette so dark mode just works. */
export function Text({ variant = "body", tone = "ink", style, ...props }: TextProps & { variant?: Variant; tone?: "ink" | "muted" | "error" | "good" | "link" }) {
  const c = useColors();
  const color = { ink: c.ink, muted: c.muted, error: c.raspberry, good: c.jade, link: c.link }[tone];
  const family = variant === "title" || variant === "heading" ? font.display : variant === "label" || variant === "link" ? font.bodyBold : font.body;
  return <RNText {...props} style={[{ color, fontFamily: family, ...sizes[variant] }, style]} />;
}
