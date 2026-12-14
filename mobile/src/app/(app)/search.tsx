import { Search as SearchIcon, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { api } from "@/api";
import { font, radius, space, useColors } from "@/theme";
import type { Expense } from "@/types";
import { ExpenseList } from "@/ui/ExpenseList";
import { Header } from "@/ui/Header";
import { Empty, Loading } from "@/ui/List";
import { Text } from "@/ui/Text";

/** Search every expense you can see (descriptions and notes), in all groups and with friends. */
export default function SearchScreen() {
  const c = useColors();
  const [text, setText] = useState("");
  const [results, setResults] = useState<Expense[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) return; // the screen asks for two letters; old results aren't shown
    const t = setTimeout(() => {
      setLoading(true);
      api<Expense[]>(`/expenses/?q=${encodeURIComponent(q)}`).then(setResults).catch(() => setResults([])).finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Header title="Search" />
      <View style={{ padding: space.l, paddingBottom: space.s }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: c.line, borderRadius: radius.m, paddingHorizontal: 12, backgroundColor: c.inputBg }}>
          <SearchIcon size={18} color={c.muted} />
          <TextInput value={text} onChangeText={setText} autoFocus placeholder="Description or notes, in every group" placeholderTextColor={c.muted}
                     accessibilityLabel="Search all expenses" returnKeyType="search" autoCorrect={false}
                     style={{ flex: 1, minHeight: 48, color: c.ink, fontFamily: font.body, fontSize: 16 }} />
          {text ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => setText("")}><X size={18} color={c.muted} /></Pressable> : null}
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: space.l, paddingTop: space.s, gap: space.m }} keyboardShouldPersistTaps="handled">
        {text.trim().length < 2 ? <Text tone="muted">Type at least two letters.</Text>
          : loading && !results ? <Loading />
          : results && results.length === 0 ? <Empty title="Nothing found" body={`No expenses match "${text.trim()}".`} />
          : results ? (
            <>
              <Text variant="small" tone="muted" accessibilityLiveRegion="polite">{results.length} {results.length === 1 ? "expense" : "expenses"}</Text>
              <ExpenseList expenses={results} />
            </>
          ) : null}
      </ScrollView>
    </View>
  );
}
