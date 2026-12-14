import { router } from "expo-router";
import { ReceiptText, Scale, Wallet } from "lucide-react-native";
import { useRef, useState } from "react";
import { FlatList, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { storage, WELCOME_SEEN } from "@/storage";
import { radius, space, useColors } from "@/theme";
import { Button } from "@/ui/Button";
import { Brand } from "@/ui/Screen";
import { Text } from "@/ui/Text";

const SLIDES = [
  { Icon: ReceiptText, title: "Add a bill in seconds", body: "Split dinners, trips and rent equally, by shares, by percent, or item by item. Splitly does the rounding fairly." },
  { Icon: Scale, title: "Always know who owes who", body: "Balances update as you go. Settle up with the fewest payments, in cash or with UPI." },
  { Icon: Wallet, title: "See where your money goes", body: "Your own spends plus your share of groups, with budgets, bills and a monthly summary. Only you see your personal spends." },
];

/** Three short slides the first time the app opens. Skippable; never shown again once dismissed. */
export default function Welcome() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [height, setHeight] = useState(0); // slides fill the space between the logo and the buttons
  const list = useRef<FlatList>(null);

  const finish = async (to: "/login" | "/register") => {
    await storage.set(WELCOME_SEEN, "1");
    router.replace(to);
  };
  const last = index === SLIDES.length - 1;
  return (
    <View style={{ flex: 1, backgroundColor: c.paper, paddingTop: insets.top + space.l, paddingBottom: insets.bottom + space.l }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: space.xl }}>
        <Brand size={34} />
        {!last && <Button kind="link" title="Skip" accessibilityLabel="Skip the introduction" onPress={() => finish("/login")} />}
      </View>
      <FlatList ref={list} data={SLIDES} style={{ flex: 1 }} getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(s) => s.title}
                onScroll={(e) => setIndex(Math.min(SLIDES.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))} scrollEventThrottle={32}
                renderItem={({ item, index: i }) => (
                  <View style={{ width, height: height || undefined, paddingHorizontal: space.xl, justifyContent: "center", gap: space.l }}
                        accessible accessibilityLabel={`Slide ${i + 1} of ${SLIDES.length}. ${item.title}. ${item.body}`}>
                    <View style={{ width: 96, height: 96, borderRadius: radius.l, backgroundColor: c.marigold, alignItems: "center", justifyContent: "center" }}>
                      <item.Icon size={48} color="#1e2b2f" strokeWidth={1.75} />
                    </View>
                    <Text variant="title" style={{ fontSize: 32, lineHeight: 38 }}>{item.title}</Text>
                    <Text style={{ fontSize: 18, lineHeight: 27 }} tone="muted">{item.body}</Text>
                  </View>
                )} />
      <View style={{ paddingHorizontal: space.xl, gap: space.m }}>
        <View style={{ flexDirection: "row", gap: 8, justifyContent: "center" }} importantForAccessibility="no-hide-descendants">
          {SLIDES.map((s, i) => (
            <View key={s.title} style={{ width: i === index ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === index ? c.ink : c.line }} />
          ))}
        </View>
        {last ? (
          <>
            <Button title="Create an account" onPress={() => finish("/register")} />
            <Button kind="secondary" title="I already have an account" onPress={() => finish("/login")} />
          </>
        ) : (
          <Button title="Next" onPress={() => { list.current?.scrollToOffset({ offset: (index + 1) * width, animated: true }); setIndex(index + 1); }} />
        )}
      </View>
    </View>
  );
}
