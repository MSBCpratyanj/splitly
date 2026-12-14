import Constants from "expo-constants";
import { ExternalLink } from "lucide-react-native";
import { Linking, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { API_URL } from "@/api";
import { radius, space, useColors } from "@/theme";
import { Button } from "@/ui/Button";
import { Header } from "@/ui/Header";
import { Card, Row, SectionTitle } from "@/ui/List";
import { Brand } from "@/ui/Screen";
import { Text } from "@/ui/Text";

const SOURCE = "https://github.com/MSBCpratyanj/splitly";

/** Version, what Splitly keeps about you, and where the code lives. */
export default function About() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const facts = [
    ["What's stored", "Your name, email, password (hashed, never readable), groups, expenses, comments, receipts and, if you use Money, your personal spends, income, budgets and imported bank lines."],
    ["Who sees it", "Group expenses: the people in that group. Expenses with a friend: the two of you. Personal spends, income, budgets and imports: only you."],
    ["On this phone", "Only your login token, kept in the phone's secure storage, and your appearance and app lock settings."],
    ["Money", "Splitly never moves money. Pay with UPI hands over to your UPI app; recording a payment only updates balances."],
    ["Emails", "Invites, reminders, password resets and, if switched on, activity emails. No marketing."],
  ];
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="About Splitly" />
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l, paddingBottom: insets.bottom + space.xxl }}>
        <View style={{ alignItems: "center", gap: space.s, paddingVertical: space.m }}>
          <Brand />
          <Text tone="muted">Split bills with friends. Track your own money.</Text>
        </View>
        <Card>
          <Row first title="Version" right={<Text tone="muted">{Constants.expoConfig?.version ?? "dev"}</Text>} />
          <Row title="Server" subtitle={API_URL} right={<View />} />
        </Card>

        <SectionTitle>Your data</SectionTitle>
        <View style={{ gap: space.m, padding: space.m, borderRadius: radius.m, backgroundColor: c.sheet, borderWidth: 0.5, borderColor: c.line }}>
          {facts.map(([h, b]) => (
            <View key={h} style={{ gap: 2 }}>
              <Text variant="label">{h}</Text>
              <Text variant="small" tone="muted">{b}</Text>
            </View>
          ))}
        </View>
        <Text variant="small" tone="muted">To delete your account or get a copy of your data, contact whoever runs your Splitly server.</Text>
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 1 }}><Button kind="secondary" small title="Privacy policy" onPress={() => Linking.openURL(`${SOURCE}/blob/main/docs/PRIVACY.md`)} /></View>
          <View style={{ flex: 1 }}><Button kind="secondary" small title="Terms" onPress={() => Linking.openURL(`${SOURCE}/blob/main/docs/TERMS.md`)} /></View>
        </View>

        <Button kind="secondary" title="Source code on GitHub" icon={<ExternalLink size={16} color={c.ink} />} onPress={() => Linking.openURL(SOURCE)} />
        <Text variant="small" tone="muted" style={{ textAlign: "center" }}>Fonts: Bricolage Grotesque and Atkinson Hyperlegible Next (SIL Open Font License). Icons: Lucide (ISC).</Text>
      </ScrollView>
    </View>
  );
}
