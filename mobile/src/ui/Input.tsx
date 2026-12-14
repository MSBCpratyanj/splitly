import { Eye, EyeOff } from "lucide-react-native";
import { forwardRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { font, radius, useColors } from "../theme";
import { Text } from "./Text";

/** Ref type for a text field: `useRef<InputRef>(null)`, then `ref.current?.focus()`. */
export type InputRef = ComponentRef<typeof TextInput>;

/** Labelled text field. Pass `secure` for passwords: it gets a show/hide button. */
export const Input = forwardRef<InputRef, TextInputProps & { label: string; secure?: boolean; hint?: string; error?: string }>(function Input(
  { label, secure, hint, error, style, ...props },
  ref,
) {
  const c = useColors();
  const [shown, setShown] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">{label}</Text>
      <View style={[styles.box, { backgroundColor: c.inputBg, borderColor: error ? c.raspberry : focused ? c.ink : c.line }]}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={c.muted}
          secureTextEntry={secure && !shown}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          {...props}
          style={[styles.input, { color: c.ink, fontFamily: font.body }, style]}
        />
        {secure && (
          <Pressable accessibilityRole="button" accessibilityLabel={shown ? "Hide password" : "Show password"} hitSlop={10} onPress={() => setShown(!shown)} style={styles.eye}>
            {shown ? <EyeOff size={20} color={c.muted} /> : <Eye size={20} color={c.muted} />}
          </Pressable>
        )}
      </View>
      {error ? <Text variant="small" tone="error">{error}</Text> : hint ? <Text variant="small" tone="muted">{hint}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radius.s, minHeight: 50 },
  input: { flex: 1, fontSize: 16, paddingHorizontal: 14, paddingVertical: 12 },
  eye: { paddingRight: 14 },
});
