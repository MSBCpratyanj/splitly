import { CircleCheck, CircleDashed, CircleDot, Crown } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { formatMoney } from "../money";

interface Bill {
  id: number;
  description: string;
  cost: string;
  currency: string;
  repeat_interval: string;
  next_due: string;
  reminder_days: number | null;
  your_share: string;
  this_month: null | {
    expense: number;
    date: string;
    payer: number | null;
    people: { user: number; name: string; share: string; paid: string; status: "paid" | "partly" | "unpaid" | "payer" | "n/a" }[];
  };
}

const STATUS = {
  payer: { icon: Crown, label: "paid the bill" },
  paid: { icon: CircleCheck, label: "paid their share" },
  partly: { icon: CircleDot, label: "paid part" },
  unpaid: { icon: CircleDashed, label: "not paid yet" },
  "n/a": { icon: CircleDashed, label: "" },
};

const day = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Repeating bills in a group: next due date, reminder setting, and who has paid this month. */
export default function Bills({ groupId, version }: { groupId: number; version: number }) {
  const { user: me } = useAuth();
  const [bills, setBills] = useState<Bill[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<Bill[]>(`/groups/${groupId}/bills/`).then(setBills).catch((e) => setError(e.message));
  }, [groupId]);
  useEffect(load, [load, version]);

  const setReminder = async (id: number, days: number) => {
    try {
      await api(`/expenses/${id}/bill-reminder/`, { method: "PUT", body: { days } });
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    }
  };

  if (error) return <p className="error">{error}</p>;
  if (!bills) return <p className="muted">Loading bills…</p>;
  if (bills.length === 0)
    return <p className="empty">No repeating bills yet. When you add an expense, set “Repeat” to every month for rent, wifi or electricity.</p>;

  return (
    <ul className="bills">
      {bills.map((b) => (
        <li key={b.id} className="sheet bill">
          <div className="bill-head">
            <div>
              <strong>{b.description}</strong>
              <div className="muted small">
                {formatMoney(b.cost, b.currency)} every {b.repeat_interval.replace("ly", "")}. Next on {day(b.next_due)}.
                {Number(b.your_share) > 0 && <> Your share {formatMoney(b.your_share, b.currency)}.</>}
              </div>
            </div>
            <label className="inline-select small">
              Reminder
              <select value={b.reminder_days ?? 0} onChange={(e) => setReminder(b.id, Number(e.target.value))} aria-label={`Reminder for ${b.description}`}>
                <option value={0}>Off</option>
                <option value={1}>1 day before</option>
                <option value={3}>3 days before</option>
                <option value={7}>A week before</option>
              </select>
            </label>
          </div>
          {b.this_month ? (
            <div className="bill-month">
              <span className="muted small">This month ({day(b.this_month.date)}):</span>
              <ul>
                {b.this_month.people.filter((p) => p.status !== "n/a").map((p) => {
                  const S = STATUS[p.status];
                  return (
                    <li key={p.user} className={`bill-person ${p.status}`}>
                      <S.icon size={16} aria-hidden="true" />
                      <span>
                        <strong>{p.user === me!.id ? "You" : p.name}</strong> {S.label}
                        {p.status === "partly" && ` (${formatMoney(p.paid, b.currency)} of ${formatMoney(p.share, b.currency)})`}
                        {p.status === "unpaid" && ` (${formatMoney(p.share, b.currency)})`}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {b.this_month.payer === null && <p className="muted small">Paid by several people, so there's nothing to track.</p>}
            </div>
          ) : (
            <p className="muted small">No copy of this bill yet this month.</p>
          )}
        </li>
      ))}
    </ul>
  );
}
