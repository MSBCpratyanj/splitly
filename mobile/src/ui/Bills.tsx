import { CircleCheck, CircleDashed, CircleDot, Crown } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "../api";
import { useAuth } from "../auth";
import { formatMoney } from "../money";
import { radius, space, useColors } from "../theme";
import { Choice, PickerField } from "./Fields";
import { Card, Empty, ErrorView, Loading } from "./List";
import { Sheet } from "./Sheet";
import { Text } from "./Text";

interface Bill {
  id: number; description: string; cost: string; currency: string; repeat_interval: string; next_due: string;
  reminder_days: number | null; your_share: string;
  this_month: null | { expense: number; date: string; payer: number | null;
    people: { user: number; name: string; share: string; paid: string; status: "paid" | "partly" | "unpaid" | "payer" | "n/a" }[] };
}
const REMINDERS = [{ v: 0, l: "Off" }, { v: 1, l: "1 day before" }, { v: 3, l: "3 days before" }, { v: 7, l: "A week before" }];
const day = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Repeating bills in a group (rent, wifi): next due date, email reminder, and who has paid this month. */
export function Bills({ groupId, toast }: { groupId: string; toast: (m: string) => void }) {
  const c = useColors();
  const { user: me } = useAuth();
  const [bills, setBills] = useState<Bill[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Bill | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    api<Bill[]>(`/groups/${groupId}/bills/`).then(setBills).catch((e) => setError(e.message));
  }, [groupId, retry]);

  const setReminder = async (b: Bill, days: number) => {
    setEditing(null);
    try {
      await api(`/expenses/${b.id}/bill-reminder/`, { method: "PUT", body: { days } });
      setBills(bills!.map((x) => (x.id === b.id ? { ...x, reminder_days: days || null } : x)));
      toast(days ? `Everyone gets an email ${REMINDERS.find((r) => r.v === days)!.l}` : "Reminder off");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not change the reminder.");
    }
  };

  const STATUS = {
    payer: { Icon: Crown, label: "paid the bill", color: c.ink },
    paid: { Icon: CircleCheck, label: "paid their share", color: c.jade },
    partly: { Icon: CircleDot, label: "paid part", color: c.marigold },
    unpaid: { Icon: CircleDashed, label: "not paid yet", color: c.raspberry },
    "n/a": { Icon: CircleDashed, label: "", color: c.muted },
  };

  if (error) return <ErrorView message={error} onRetry={() => { setError(""); setRetry(retry + 1); }} />;
  if (!bills) return <Loading />;
  if (bills.length === 0) return <Empty title="No repeating bills" body='When you add an expense, set "Repeat" to every month for rent, wifi or electricity. It shows up here.' />;
  return (
    <View style={{ gap: space.m }}>
      {bills.map((b) => (
        <Card key={b.id}>
          <View style={{ padding: space.m, gap: space.s }}>
            <Text variant="heading" style={{ fontSize: 17 }}>{b.description}</Text>
            <Text variant="small" tone="muted">
              {formatMoney(b.cost, b.currency)} every {b.repeat_interval.replace("ly", "")}. Next on {day(b.next_due)}.
              {Number(b.your_share) > 0 ? ` Your share ${formatMoney(b.your_share, b.currency)}.` : ""}
            </Text>
            <PickerField label="Email reminder" value={REMINDERS.find((r) => r.v === (b.reminder_days ?? 0))?.l ?? `${b.reminder_days} days before`} onPress={() => setEditing(b)} />
            {b.this_month ? (
              <View style={{ gap: 6, padding: space.s, borderRadius: radius.s, backgroundColor: c.lineSoft }}>
                <Text variant="small" tone="muted">This month ({day(b.this_month.date)})</Text>
                {b.this_month.people.filter((p) => p.status !== "n/a").map((p) => {
                  const S = STATUS[p.status];
                  return (
                    <View key={p.user} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                      <S.Icon size={16} color={S.color} />
                      <Text variant="small" style={{ flex: 1 }}>
                        <Text variant="label">{p.user === me!.id ? "You" : p.name}</Text> {S.label}
                        {p.status === "partly" ? ` (${formatMoney(p.paid, b.currency)} of ${formatMoney(p.share, b.currency)})` : ""}
                        {p.status === "unpaid" ? ` (${formatMoney(p.share, b.currency)})` : ""}
                      </Text>
                    </View>
                  );
                })}
                {b.this_month.payer === null && <Text variant="small" tone="muted">Paid by several people, so there's nothing to track.</Text>}
              </View>
            ) : <Text variant="small" tone="muted">No copy of this bill yet this month.</Text>}
          </View>
        </Card>
      ))}
      <Sheet visible={!!editing} title={editing ? `Reminder for ${editing.description}` : ""} onClose={() => setEditing(null)}>
        {REMINDERS.map((r) => <Choice key={r.v} label={r.l} selected={(editing?.reminder_days ?? 0) === r.v} onPress={() => setReminder(editing!, r.v)} />)}
      </Sheet>
    </View>
  );
}
