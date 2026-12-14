import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { formatMoney } from "../money";
import type { Group } from "../types";
import { CategoryBars, MonthBars, type CategoryPoint, type MonthPoint } from "./Charts";

interface Stats {
  currency: string;
  currencies: string[];
  converted: boolean;
  rates_as_of: string | null;
  skipped_currencies: string[];
  total: string;
  by_month: MonthPoint[];
  by_category: CategoryPoint[];
}

/** Your share of spending (payments excluded). Pass groupId to limit it to one group. */
export default function SpendingView({ groupId, groups, version = 0 }: { groupId?: number; groups?: Group[]; version?: number }) {
  const { user } = useAuth();
  const [months, setMonths] = useState(12);
  const [group, setGroup] = useState<string>(groupId ? String(groupId) : "");
  const [currency, setCurrency] = useState(user?.default_currency ?? "INR");
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const q = new URLSearchParams({ months: String(months), currency });
    if (group) q.set("group", group);
    api<Stats>(`/stats/?${q}`)
      .then((s) => {
        setStats(s);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load spending."));
  }, [months, group, currency, version]);

  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const currencies = stats ? Array.from(new Set([currency, ...stats.currencies])) : [currency];

  return (
    <div className="spending">
      {/* One row of filters above the charts */}
      <div className="filters">
        <label>
          Period
          <select value={months} onChange={(e) => setMonths(Number(e.target.value))}>
            <option value={3}>Last 3 months</option>
            <option value={6}>Last 6 months</option>
            <option value={12}>Last 12 months</option>
            <option value={24}>Last 2 years</option>
          </select>
        </label>
        {!groupId && groups && (
          <label>
            Group
            <select value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="">All groups and friends</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Show in
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="error">{error}</p>}
      {!stats && !error && <p className="muted">Adding up your spending…</p>}
      {stats && (
        <>
          <p className="spend-total">
            Your share of spending: <strong>{formatMoney(stats.total, stats.currency)}</strong>
            {stats.converted && <span className="muted small"> (other currencies converted at ECB rates{stats.rates_as_of ? ` of ${stats.rates_as_of}` : ""})</span>}
          </p>
          {stats.skipped_currencies.length > 0 && (
            <p className="muted small">Not included, because there's no exchange rate yet: {stats.skipped_currencies.join(", ")}.</p>
          )}
          {Number(stats.total) === 0 ? (
            <div className="empty"><img className="empty-art" src="/empty-money.png" alt="" width="132" height="132" /><p>No spending in this period. Expenses you're part of show up here.</p></div>
          ) : (
            <div className="chart-grid">
              <section className="sheet chart-card">
                <h3>By month</h3>
                <MonthBars data={stats.by_month} currency={stats.currency} currentMonth={currentMonth} />
              </section>
              <section className="sheet chart-card">
                <h3>By category</h3>
                <CategoryBars data={stats.by_category} currency={stats.currency} />
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
