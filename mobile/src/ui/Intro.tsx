import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from "react-native";
import { font } from "../theme";

/** Matches the native splash in app.json: same background, same 200-point image in the centre. */
const INK = "#0D232A";
const SIZE = 200;
const SPREAD = (44 / 1024) * SIZE;   // how far apart the halves start (as in assets/splash-icon.png)

/**
 * A one-second intro after the splash screen: the two receipt halves snap together, the sparkle pops,
 * "Splitly" fades in, then everything fades into the app. It starts from exactly the splash picture, so
 * there's no jump. Only on a cold start, and skipped when the phone asks to reduce motion.
 */
export function Intro({ onDone }: { onDone: () => void }) {
  const [join] = useState(() => new Animated.Value(0));      // 0 = apart (splash), 1 = together
  const [pop] = useState(() => new Animated.Value(0));       // sparkle
  const [word] = useState(() => new Animated.Value(0));      // "Splitly"
  const [fade] = useState(() => new Animated.Value(1));      // the whole overlay
  const [started, setStarted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (cancelled) return;
      setStarted(true);
      if (reduce) {
        Animated.timing(fade, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => onDone());
        return;
      }
      Animated.sequence([
        Animated.delay(80),
        Animated.parallel([
          Animated.timing(join, { toValue: 1, duration: 320, easing: Easing.out(Easing.back(2)), useNativeDriver: true }),
          Animated.sequence([
            Animated.delay(220),
            Animated.timing(pop, { toValue: 1, duration: 300, easing: Easing.out(Easing.back(3)), useNativeDriver: true }),
          ]),
          Animated.sequence([
            Animated.delay(340),
            Animated.timing(word, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          ]),
        ]),
        Animated.delay(320),
        Animated.timing(fade, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]).start(() => onDone());
    });
    return () => { cancelled = true; };
  }, [join, pop, word, fade, onDone]);

  const leftX = join.interpolate({ inputRange: [0, 1], outputRange: [-SPREAD, 0] });
  const rightX = join.interpolate({ inputRange: [0, 1], outputRange: [SPREAD, 0] });
  const layer = [StyleSheet.absoluteFill, { width: SIZE, height: SIZE }];
  return (
    <Animated.View pointerEvents={started ? "none" : "auto"} accessible accessibilityLabel="Splitly"
                   style={[StyleSheet.absoluteFill, { backgroundColor: INK, alignItems: "center", justifyContent: "center", opacity: fade }]}>
      <View style={{ width: SIZE, height: SIZE }}>
        <Animated.Image source={require("../../assets/intro-left.png")} style={[layer, { transform: [{ translateX: leftX }] }]} />
        <Animated.Image source={require("../../assets/intro-right.png")} style={[layer, { transform: [{ translateX: rightX }] }]} />
        <Animated.Image source={require("../../assets/intro-sparkle.png")}
                        style={[layer, { opacity: pop, transform: [{ translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
                                                                   { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }]} />
      </View>
      {/* Below the logo without moving it, so the logo stays where the splash put it. */}
      <Animated.Text style={{ position: "absolute", top: "50%", marginTop: SIZE / 2 + 14, color: "#F3F5F2", fontFamily: font.display, fontSize: 34,
                              letterSpacing: -0.5, opacity: word, transform: [{ translateY: word.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
        Splitly
      </Animated.Text>
    </Animated.View>
  );
}
