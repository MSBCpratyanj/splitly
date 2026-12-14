import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "../api";
import { useAuth } from "../auth";
import { formatMoney } from "../money";
import { space } from "../theme";
import { CURRENCIES, type Group } from "../types";
import { CategoryBars, MonthBars, type CategoryPoint, type MonthPoint } from "./Charts";
import { Choice, PickerField } from "./Fields";
import { Card, Empty, ErrorView, Loading, SectionTitle } from "./List";
import { Sheet } from "./Sheet";
import { Text } from "./Text";

interface Stats {
  currency: string; currencies: string[]; converted: boolean; rates_as_of: string | null; skipped_currencies: string[];
  total: string; by_month: MonthPoint[]; by_category: CategoryPoint[];
}
const PERIODS = [{ v: 3, l: "Last 3 months" }, { v: 6, l: "Last 6 months" }, { v: 12, l: "Last 12 months" }, { v: 24, l: "Last 2 years" }];

/** Your share of spending (payments left out), by month and by category. groupId limits it to one group. */
export function SpendingView({ groupId, groups, version = 0 }: { groupId?: number; groups?: Group[]; version?: number }) {
  const { user } = useAuth();
  const [months, setMonths] = useState(12);
  const [group, setGroup] = useState(groupId ? String(groupId) : "");
  const [currency, setCurrency] = useState(user?.default_currency || "INR");
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<null | "period" | "group" | "currency">(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const q = `months=${months}&currency=${currency}${group ? `&group=${group}` : ""}`;
    api<Stats>(`/stats/?${q}`).then((s) => { setStats(s); setError(""); }).catch((e) => setError(e instanceof Error ? e.message : "Could not load spending."));
  }, [months, group, currency, version, retry]);

  const now = new Date();
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const currencies = Array.from(new Set([currency, ...(stats?.currencies ?? []), ...CURRENCIES]));
  const groupName = group ? groups?.find((g) => String(g.id) === group)?.name ?? "This group" : "Everything";

  return (
    <View style={{ gap: space.l }}>
      <View style={{ flexDirection: "row", gap: space.s }}>
        <PickerField label="Period" value={PERIODS.find((p) => p.v === months)!.l} onPress={() => setSheet("period")} />
        <View style={{ width: 100 }}><PickerField label="Show in" value={currency} onPress={() => setSheet("currency")} /></View>
      </View>
      {!groupId && groups && <PickerField label="Group" value={groupName} onPress={() => setSheet("group")} />}

      {error ? <ErrorView message={error} onRetry={() => setRetry(retry + 1)} /> : !stats ? <Loading /> : Number(stats.total) === 0 ? (
        <Empty art="money" title="No spending yet" body="Your share of expenses shows here, by month and by category." />
      ) : (
        <>
          <View>
            <Text variant="small" tone="muted">Your share, {PERIODS.find((p) => p.v === months)!.l.toLowerCase()}</Text>
            <Text variant="title" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(stats.total, stats.currency)}</Text>
            {stats.converted && <Text variant="small" tone="muted">Other currencies converted at ECB rates{stats.rates_as_of ? ` from ${stats.rates_as_of}` : ""}.</Text>}
            {stats.skipped_currencies.length > 0 && <Text variant="small" tone="error">Not included (no rate): {stats.skipped_currencies.join(", ")}.</Text>}
          </View>
          <SectionTitle>By month</SectionTitle>
          <Card><View style={{ padding: space.m }}><MonthBars data={stats.by_month} currency={stats.currency} current={current} /></View></Card>
          <SectionTitle>By category</SectionTitle>
          <Card><View style={{ padding: space.m }}><CategoryBars data={stats.by_category} currency={stats.currency} /></View></Card>
        </>
      )}

      <Sheet visible={sheet === "period"} title="Period" onClose={() => setSheet(null)}>
        {PERIODS.map((p) => <Choice key={p.v} label={p.l} selected={months === p.v} onPress={() => { setMonths(p.v); setSheet(null); }} />)}
      </Sheet>
      <Sheet visible={sheet === "currency"} title="Show amounts in" onClose={() => setSheet(null)}>
        {currencies.map((cur) => <Choice key={cur} label={cur} selected={currency === cur} onPress={() => { setCurrency(cur); setSheet(null); }} />)}
      </Sheet>
      <Sheet visible={sheet === "group"} title="Group" onClose={() => setSheet(null)}>
        <Choice label="Everything" detail="All groups and friends" selected={!group} onPress={() => { setGroup(""); setSheet(null); }} />
        {groups?.map((g) => <Choice key={g.id} label={g.name} selected={group === String(g.id)} onPress={() => { setGroup(String(g.id)); setSheet(null); }} />)}
      </Sheet>
    </View>
  );
}
