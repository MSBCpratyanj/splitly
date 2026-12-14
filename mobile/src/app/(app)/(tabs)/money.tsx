import { router} from "expo-router";
import { ChartColumn, ChevronLeft, FileUp, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/api";
import { useOnFocus } from "@/hooks";
import { CategoryIcon } from "@/icons";
import { formatMoney } from "@/money";
import { font, radius, space, useColors } from "@/theme";
import type { Expense, Income } from "@/types";
import { Button } from "@/ui/Button";
import { CategoryBars } from "@/ui/Charts";
import { ExpenseList } from "@/ui/ExpenseList";
import { Card, Empty, ErrorView, Loading, Row, SectionTitle } from "@/ui/List";
import { TabPage } from "@/ui/TabPage";
import { Text } from "@/ui/Text";
import { useToast } from "@/ui/Toast";

export interface Budget { id: number; category: string; label: string; amount: string; currency: string; spent: string; percent: number; missing_currencies: string[] }
interface Summary {
  month: string; currency: string; total: string; personal: string; shared: string; previous_total: string;
  by_category: { category: string; label: string; amount: string }[]; budgets: Budget[];
  upcoming_bills: { expense: number; description: string; your_share: string; currency: string; due: string; personal: boolean; group: number | null; group_name: string | null }[];
  skipped_currencies: string[]; income: string; net: string;
}

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
const shiftMonth = (m: string, by: number) => {
  const d = new Date(`${m}-01T00:00:00`);
  d.setMonth(d.getMonth() + by);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const thisMonth = () => shiftMonth(new Date().toISOString().slice(0, 7), 0);
const short = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Splitly Money: what you really spent this month (your own spends + your share of groups), money in, budgets and bills. */
export default function MoneyTab() {
  const c = useColors();
  const toast = useToast();
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState<Summary | null>(null);
  const [personal, setPersonal] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    try {
      const [s, p, inc] = await Promise.all([
        api<Summary>(`/money/summary/?month=${month}`), api<Expense[]>("/expenses/?personal=1"), api<Income[]>(`/income/?month=${month}`),
      ]);
      setData(s);
      setPersonal(p.filter((e) => e.date.startsWith(month)));
      setIncomes(inc);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your money summary.");
    } finally {
      setRefreshing(false);
    }
  }, [month]);
  useOnFocus(useCallback(() => { load(); }, [load]));

  const removeBudget = async (b: Budget) => {
    try {
      await api(`/budgets/${b.id}/`, { method: "DELETE" });
      toast(`Removed the ${b.label} budget`);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not remove.");
    }
  };

  const isCurrent = month === thisMonth();
  const total = Number(data?.total ?? 0);
  const prev = Number(data?.previous_total ?? 0);
  const personalPct = total > 0 ? (Number(data!.personal) / total) * 100 : 0;
  const net = Number(data?.net ?? 0);
  const iconBtn = { width: 44, height: 44, borderRadius: 22, alignItems: "center" as const, justifyContent: "center" as const };

  return (
    <TabPage title="Money" refreshing={refreshing} onRefresh={() => load(true)}
             right={<Pressable accessibilityRole="button" accessibilityLabel="Spending charts" onPress={() => router.push("/spending")} style={iconBtn}><ChartColumn size={22} color={c.ink} /></Pressable>}>
      <View style={{ flexDirection: "row", gap: space.s }}>
        <View style={{ flex: 1 }}><Button title="Add a spend" small icon={<Plus size={16} color={c.onSolid} />} onPress={() => router.push("/expense/new?personal=1")} /></View>
        <View style={{ flex: 1 }}><Button title="Add income" small kind="secondary" icon={<Plus size={16} color={c.ink} />} onPress={() => router.push("/income/new")} /></View>
      </View>

      <Button kind="link" title="Import a bank statement (CSV)" icon={<FileUp size={16} color={c.link} />} onPress={() => router.push("/import")} />

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }} accessibilityRole="toolbar">
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => setMonth(shiftMonth(month, -1))} style={iconBtn}><ChevronLeft size={22} color={c.ink} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={isCurrent ? monthLabel(month) : `${monthLabel(month)}. Back to this month`} disabled={isCurrent} onPress={() => setMonth(thisMonth())}>
          <Text variant="heading" style={{ fontSize: 18, textAlign: "center" }}>{monthLabel(month)}</Text>
          {!isCurrent && <Text variant="small" style={{ color: c.link, textAlign: "center" }}>Back to this month</Text>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" disabled={isCurrent} onPress={() => setMonth(shiftMonth(month, 1))} style={[iconBtn, { opacity: isCurrent ? 0.3 : 1 }]}>
          <ChevronRight size={22} color={c.ink} />
        </Pressable>
      </View>

      {error ? <ErrorView message={error} onRetry={() => load()} /> : !data ? <Loading /> : (
        <>
          <View style={{ backgroundColor: c.solid, borderRadius: radius.l, padding: space.l, gap: space.s }}>
            <Text variant="small" style={{ color: c.onSolid, opacity: 0.75 }}>You spent</Text>
            <Text style={{ color: c.onSolid, fontFamily: font.display, fontSize: 34, lineHeight: 40, fontVariant: ["tabular-nums"] }}>{formatMoney(data.total, data.currency)}</Text>
            <Text variant="small" style={{ color: c.onSolid, opacity: 0.75 }}>
              {prev === 0 ? "Nothing recorded the month before." : total === prev ? "The same as the month before."
                : `${formatMoney(Math.abs(total - prev), data.currency)} ${total > prev ? "more" : "less"} than ${monthLabel(shiftMonth(month, -1)).split(" ")[0]}.`}
            </Text>
            {total > 0 && (
              <View accessible accessibilityLabel={`Personal ${formatMoney(data.personal, data.currency)}, your share of groups ${formatMoney(data.shared, data.currency)}`} style={{ gap: 6, marginTop: 4 }}>
                <View style={{ flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden", gap: 2 }}>
                  {Number(data.personal) > 0 && <View style={{ width: `${personalPct}%`, backgroundColor: c.marigold }} />}
                  {Number(data.shared) > 0 && <View style={{ flex: 1, backgroundColor: "#7fb8a4" }} />}
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: space.m }}>
                  <Text variant="small" style={{ color: c.onSolid }}><Text style={{ color: c.marigold }}>■</Text> Personal {formatMoney(data.personal, data.currency)}</Text>
                  <Text variant="small" style={{ color: c.onSolid }}><Text style={{ color: "#7fb8a4" }}>■</Text> Groups {formatMoney(data.shared, data.currency)}</Text>
                </View>
              </View>
            )}
            <View style={{ flexDirection: "row", borderTopWidth: 0.5, borderTopColor: "rgba(255,255,255,0.25)", paddingTop: space.s, marginTop: 4 }}>
              {[["Money in", data.income], ["Spent", data.total], [net >= 0 ? "Left over" : "Overspent", String(Math.abs(net))]].map(([l, v]) => (
                <View key={l} style={{ flex: 1 }}>
                  <Text variant="small" style={{ color: c.onSolid, opacity: 0.75 }}>{l}</Text>
                  <Text style={{ color: c.onSolid, fontFamily: font.displayMedium, fontVariant: ["tabular-nums"] }}>{formatMoney(v, data.currency)}</Text>
                </View>
              ))}
            </View>
            {data.skipped_currencies.length > 0 && <Text variant="small" style={{ color: c.onSolid, opacity: 0.75 }}>Not included (no exchange rate): {data.skipped_currencies.join(", ")}.</Text>}
          </View>

          <SectionTitle action={<Button kind="link" small title="Set a budget" onPress={() => router.push(`/budget?currency=${data.currency}&taken=${data.budgets.map((b) => b.category).join(",")}`)} />}>Budgets</SectionTitle>
          {data.budgets.length === 0 ? <Text tone="muted">No budgets yet. Set a monthly limit for everything, for one category like Food, or for a category of your own like Pets.</Text> : (
            <Card>
              {data.budgets.map((b, i) => {
                const state = b.percent > 100 ? "over" : b.percent >= 80 ? "near" : "ok";
                const left = Number(b.amount) - Number(b.spent);
                const barColor = state === "over" ? c.raspberry : state === "near" ? c.marigold : c.jade;
                return (
                  <View key={b.id} style={{ padding: space.m, gap: 6, borderTopWidth: i ? 0.5 : 0, borderTopColor: c.lineSoft }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      {b.category !== "all" && <CategoryIcon category={b.category} size={16} />}
                      <Text variant="label" style={{ flex: 1 }}>{b.label}</Text>
                      <Pressable accessibilityRole="button" accessibilityLabel={`Change the ${b.label} budget`} hitSlop={8}
                                 onPress={() => router.push(`/budget?category=${b.category}&amount=${b.amount}&currency=${b.currency}&label=${encodeURIComponent(b.label)}`)}>
                        <Pencil size={17} color={c.muted} />
                      </Pressable>
                      <Pressable accessibilityRole="button" accessibilityLabel={`Remove the ${b.label} budget`} hitSlop={8} onPress={() => removeBudget(b)} style={{ marginLeft: 12 }}>
                        <Trash2 size={17} color={c.muted} />
                      </Pressable>
                    </View>
                    <View accessible accessibilityRole="progressbar" accessibilityLabel={`${b.label} budget used`} accessibilityValue={{ min: 0, max: 100, now: Math.min(b.percent, 100) }}
                          style={{ height: 8, borderRadius: 4, backgroundColor: c.lineSoft, overflow: "hidden" }}>
                      <View style={{ height: 8, width: `${Math.min(b.percent, 100)}%`, backgroundColor: barColor }} />
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text variant="small">{formatMoney(b.spent, b.currency)} of {formatMoney(b.amount, b.currency)}</Text>
                      <Text variant="small" tone={state === "over" ? "error" : "muted"}>{state === "over" ? `Over by ${formatMoney(-left, b.currency)}` : `${formatMoney(left, b.currency)} left`}</Text>
                    </View>
                    {b.missing_currencies.length > 0 && <Text variant="small" tone="muted">Spends in {b.missing_currencies.join(", ")} aren't counted yet (no exchange rate).</Text>}
                  </View>
                );
              })}
            </Card>
          )}

          <View style={{ flexDirection: "row", gap: space.s }}>
            <View style={{ flex: 1 }}><Button kind="secondary" small title="New category" icon={<Plus size={16} color={c.ink} />}
                                              onPress={() => router.push(`/budget?new=1&currency=${data.currency}&taken=${data.budgets.map((b) => b.category).join(",")}`)} /></View>
            <View style={{ flex: 1 }}><Button kind="secondary" small title="Your categories" onPress={() => router.push("/categories")} /></View>
          </View>

          <SectionTitle>Coming up</SectionTitle>
          {data.upcoming_bills.length === 0 ? <Text tone="muted">No repeating bills in the next 30 days.</Text> : (
            <Card>
              {data.upcoming_bills.map((b, i) => (
                <Row key={b.expense} first={i === 0} title={b.description} subtitle={`${short(b.due)}, ${b.personal ? "personal" : b.group_name ?? "with a friend"}`}
                     onPress={() => router.push(`/expense/${b.expense}`)} right={<Text style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(b.your_share, b.currency)}</Text>} />
              ))}
            </Card>
          )}

          <SectionTitle>By category</SectionTitle>
          {data.by_category.length === 0 ? <Text tone="muted">Nothing spent this month.</Text> : (
            <Card><View style={{ padding: space.m }}><CategoryBars data={data.by_category.map((x) => ({ ...x, children: [] }))} currency={data.currency} /></View></Card>
          )}

          <SectionTitle>{`Income in ${monthLabel(month).split(" ")[0]}`}</SectionTitle>
          {incomes.length === 0 ? <Text tone="muted">No income recorded this month. Add your salary or other money in to see what's left over.</Text> : (
            <Card>
              {incomes.map((inc, i) => (
                <Row key={inc.id} first={i === 0} title={inc.description} subtitle={`${short(inc.date)}, ${inc.category_label}`} onPress={() => router.push(`/income/new?edit=${inc.id}`)}
                     right={<Text tone="good" style={{ fontVariant: ["tabular-nums"] }}>+{formatMoney(inc.amount, inc.currency)}</Text>} />
              ))}
            </Card>
          )}

          <SectionTitle>{`Personal spends in ${monthLabel(month).split(" ")[0]}`}</SectionTitle>
          {personal.length === 0 ? <Empty art="money" title="No personal spends" body="Add things only you paid for, like a haircut or cash spends. Only you see them." /> : <ExpenseList expenses={personal} showGroup={false} />}
        </>
      )}
    </TabPage>
  );
}
