import { Image, View, type ImageSourcePropType } from "react-native";

const ART: Record<string, ImageSourcePropType> = {
  groups: require("../../assets/empty-groups.png"),
  expenses: require("../../assets/empty-expenses.png"),
  money: require("../../assets/empty-money.png"),
  "welcome-1": require("../../assets/welcome-1.png"),
  "welcome-2": require("../../assets/welcome-2.png"),
  "welcome-3": require("../../assets/welcome-3.png"),
};
export type ArtName = keyof typeof ART;

/**
 * One of the Splitly illustrations on a soft light circle. The circle keeps the dark outlines
 * (hair, edges) visible in dark mode too. Decorative: screen readers skip it; the text next to it says it all.
 */
export function Illustration({ name, size }: { name: ArtName; size: number }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants"
          style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#EEF2EE", alignItems: "center", justifyContent: "center" }}>
      <Image source={ART[name]} resizeMode="contain" style={{ width: size * 0.8, height: size * 0.8 }} />
    </View>
  );
}
