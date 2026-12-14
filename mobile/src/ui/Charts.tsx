import { ChevronDown, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { CategoryIcon } from "../icons";
import { formatMoney } from "../money";
import { radius, space, useColors } from "../theme";
import { Text } from "./Text";

export interface MonthPoint { month: string; amount: string }
export interface CategoryPoint { category: string; label: string; amount: string; children: { category: string; label: string; amount: string }[] }

const monthShort = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString("en-IN", { month: "short" });
const monthLong = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" });

/** Spending per month as columns. Tap a column to read its exact amount; the current month is highlighted. */
export function MonthBars({ data, currency, current }: { data: MonthPoint[]; currency: string; current?: string }) {
  const c = useColors();
  const [picked, setPicked] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => Number(d.amount)));
  const shown = picked ?? data.length - 1;
  const p = data[shown];
  return (
    <View style={{ gap: space.s }}>
      {p && <Text variant="small" tone="muted">{monthLong(p.month)}: <Text variant="label">{formatMoney(p.amount, currency)}</Text></Text>}
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: 140, gap: 4 }}>
        {data.map((d, i) => {
          const h = Math.max(2, (Number(d.amount) / max) * 120);
          const on = i === shown;
          return (
            <Pressable key={d.month} onPress={() => setPicked(i)} accessibilityRole="button"
                       accessibilityLabel={`${monthLong(d.month)}, ${formatMoney(d.amount, currency)}`}
                       style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: "100%", gap: 4 }}>
              <View style={{ width: "80%", maxWidth: 28, height: h, borderRadius: 4,
                             backgroundColor: on ? c.marigold : d.month === current ? c.ink2 : c.line }} />
              <Text style={{ fontSize: 10.5, lineHeight: 13, color: c.muted }}>{monthShort(d.month)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Spending per category as horizontal bars, biggest first. Tap one to see its subcategories. */
export function CategoryBars({ data, currency }: { data: CategoryPoint[]; currency: string }) {
  const c = useColors();
  const [open, setOpen] = useState<string | null>(null);
  const max = Math.max(1, ...data.map((d) => Number(d.amount)));
  const total = data.reduce((a, d) => a + Number(d.amount), 0) || 1;
  return (
    <View style={{ gap: 10 }}>
      {data.map((d) => {
        const isOpen = open === d.category;
        const canOpen = d.children.length > 1;
        return (
          <View key={d.category} style={{ gap: 6 }}>
            <Pressable onPress={() => canOpen && setOpen(isOpen ? null : d.category)} disabled={!canOpen}
                       accessibilityRole={canOpen ? "button" : undefined} accessibilityState={canOpen ? { expanded: isOpen } : undefined}
                       accessibilityLabel={`${d.label}, ${formatMoney(d.amount, currency)}, ${Math.round((Number(d.amount) / total) * 100)} percent`}
                       style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <CategoryIcon category={d.category} size={16} />
                <Text style={{ flex: 1 }} numberOfLines={1}>{d.label}</Text>
                <Text variant="label" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(d.amount, currency)}</Text>
                {canOpen ? (isOpen ? <ChevronDown size={16} color={c.muted} /> : <ChevronRight size={16} color={c.muted} />) : <View style={{ width: 16 }} />}
              </View>
              <View style={{ height: 8, borderRadius: radius.s, backgroundColor: c.lineSoft, overflow: "hidden" }}>
                <View style={{ height: 8, width: `${Math.max(1.5, (Number(d.amount) / max) * 100)}%`, backgroundColor: c.marigold, borderRadius: radius.s }} />
              </View>
            </Pressable>
            {isOpen && d.children.map((ch) => (
              <View key={ch.category} style={{ flexDirection: "row", paddingLeft: 24, gap: 8 }}>
                <Text variant="small" tone="muted" style={{ flex: 1 }}>{ch.label}</Text>
                <Text variant="small" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(ch.amount, currency)}</Text>
                <View style={{ width: 16 }} />
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}
