import { router } from "expo-router";
import { Fragment } from "react";
import { View } from "react-native";
import { useAuth } from "../auth";
import { CategoryIcon } from "../icons";
import { formatMoney } from "../money";
import { font, useColors } from "../theme";
import type { Expense, User } from "../types";
import { Card, Row } from "./List";
import { Text } from "./Text";

const monthLabel = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" });

function payerText(e: Expense, meId: number) {
  const payers = e.shares.filter((s) => Number(s.paid_share) > 0);
  if (payers.length !== 1) return `${payers.length} people paid ${formatMoney(e.cost, e.currency)}`;
  return `${payers[0].user.id === meId ? "You" : payers[0].user.name} paid ${formatMoney(e.cost, e.currency)}`;
}
function paymentText(e: Expense, meId: number) {
  const n = (u?: User, start = true) => (u?.id === meId ? (start ? "You" : "you") : (u?.name ?? "Someone"));
  return `${n(e.shares.find((s) => Number(s.paid_share) > 0)?.user)} paid ${n(e.shares.find((s) => Number(s.owed_share) > 0)?.user, false)}`;
}

/** Expenses grouped by month, like the website's ledger lines. */
export function ExpenseList({ expenses, showGroup = true }: { expenses: Expense[]; showGroup?: boolean }) {
  const c = useColors();
  const { user } = useAuth();
  const months: [string, Expense[]][] = [];
  for (const e of expenses) {
    const m = monthLabel(e.date);
    if (months.length && months[months.length - 1][0] === m) months[months.length - 1][1].push(e);
    else months.push([m, [e]]);
  }
  return (
    <View style={{ gap: 14 }}>
      {months.map(([m, list]) => (
        <Fragment key={m}>
          <Text variant="label" tone="muted">{m}</Text>
          <Card>
            {list.map((e, i) => {
              const d = new Date(e.date + "T00:00:00");
              const net = Number(e.my_net);
              const title = e.is_payment ? paymentText(e, user!.id) : e.description;
              const sub = [e.is_payment ? null : e.is_personal ? "Personal" : payerText(e, user!.id), showGroup ? e.group_name : null].filter(Boolean).join(", ");
              return (
                <Row key={e.id} first={i === 0} onPress={() => router.push(`/expense/${e.id}`)}
                     accessibilityLabel={`${title}, ${formatMoney(e.cost, e.currency)}, ${d.toLocaleDateString("en-IN", { day: "numeric", month: "long" })}`}
                     left={
                       <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                         <View style={{ width: 30, alignItems: "center" }}>
                           <Text variant="small" tone="muted" style={{ fontSize: 11, lineHeight: 13 }}>{d.toLocaleDateString("en-IN", { month: "short" })}</Text>
                           <Text style={{ fontFamily: font.display, fontSize: 18, lineHeight: 21 }}>{d.getDate()}</Text>
                         </View>
                         <View style={{ width: 38, height: 38, borderRadius: 9, backgroundColor: e.is_payment ? c.jadeSoft : c.lineSoft, alignItems: "center", justifyContent: "center" }}>
                           <CategoryIcon category={e.category} payment={e.is_payment} size={19} />
                         </View>
                       </View>
                     }
                     title={title} subtitle={sub || undefined}
                     right={
                       <View style={{ alignItems: "flex-end" }}>
                         {e.is_payment || e.is_personal ? (
                           <>
                             <Text variant="small" tone="muted">{e.is_payment ? "payment" : "you spent"}</Text>
                             <Text style={{ fontFamily: font.display, fontVariant: ["tabular-nums"] }}>{formatMoney(e.cost, e.currency)}</Text>
                           </>
                         ) : (
                           <>
                             <Text variant="small" tone={net > 0 ? "good" : net < 0 ? "error" : "muted"}>{net > 0 ? "you lent" : net < 0 ? "you borrowed" : "not involved"}</Text>
                             {net !== 0 && <Text tone={net > 0 ? "good" : "error"} style={{ fontFamily: font.display, fontVariant: ["tabular-nums"] }}>{formatMoney(Math.abs(net), e.currency)}</Text>}
                           </>
                         )}
                       </View>
                     } />
              );
            })}
          </Card>
        </Fragment>
      ))}
    </View>
  );
}
