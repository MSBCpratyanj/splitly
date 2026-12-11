import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { formatMoney } from "../money";
import { CategoryIcon } from "../icons";

/* Plain HTML/CSS charts. Rules (dataviz skill): one series = one colour and no legend;
   bars <= 24px with a 4px rounded data end; hairline grid; selective labels;
   a tooltip on hover/focus for every bar; a table view for every chart. */

export interface MonthPoint { month: string; amount: string }
export interface CategoryPoint { category: string; label: string; amount: string; children: { category: string; label: string; amount: string }[] }

/** Round up to a clean axis maximum: 1, 2, 2.5 or 5 times a power of ten. */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

const compact = (v: number, cur: string) =>
  v >= 10000
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: cur, notation: "compact", maximumFractionDigits: 1 }).format(v)
    : formatMoney(v, cur).replace(/\.00$/, "");

const monthName = (m: string, style: "short" | "long" = "short") =>
  new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: style, year: style === "long" ? "numeric" : undefined });

/** Monthly spending, one column per month. The current month is drawn in the accent colour. */
export function MonthBars({ data, currency, currentMonth }: { data: MonthPoint[]; currency: string; currentMonth: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const values = data.map((d) => Number(d.amount));
  const max = niceMax(Math.max(...values, 0));
  const peak = values.indexOf(Math.max(...values));
  const ticks = [max, max / 2, 0];

  if (table) {
    return (
      <figure className="chart">
        <ChartTable head={["Month", "Your share"]} rows={data.map((d) => [monthName(d.month, "long"), formatMoney(d.amount, currency)])} />
        <button className="link small" onClick={() => setTable(false)}>Show as chart</button>
      </figure>
    );
  }

  return (
    <figure className="chart">
      <div className="month-chart" role="list" aria-label={`Your share of spending per month, in ${currency}`}>
        <div className="y-axis" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ bottom: `${(t / max) * 100}%` }}>{compact(t, currency)}</span>
          ))}
        </div>
        <div className="plot">
          {ticks.map((t) => (
            <span key={t} className="gridline" style={{ bottom: `${(t / max) * 100}%` }} aria-hidden="true" />
          ))}
          {data.map((d, i) => {
            const v = values[i];
            const h = (v / max) * 100;
            const current = d.month === currentMonth;
            const label = `${monthName(d.month, "long")}: ${formatMoney(v, currency)}`;
            return (
              <div
                key={d.month}
                className="col"
                role="listitem"
                tabIndex={0}
                aria-label={label}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              >
                {(i === peak && v > 0) || (current && v > 0) ? (
                  <span className="cap-label" style={{ bottom: `calc(${h}% + 4px)` }}>{compact(v, currency)}</span>
                ) : null}
                {v > 0 && <span className={`bar ${current ? "accent" : ""}`} style={{ height: `${h}%` }} />}
                {hover === i && (
                  <span className="tooltip" role="tooltip" style={{ bottom: `calc(${Math.min(h, 80)}% + 26px)` }}>
                    <strong>{monthName(d.month, "long")}</strong>
                    <span>{formatMoney(v, currency)}</span>
                  </span>
                )}
                <span className="x-label" aria-hidden="true">{monthName(d.month)}</span>
              </div>
            );
          })}
        </div>
      </div>
      <figcaption className="chart-foot">
        <span className="muted small">
          <span className="key accent" aria-hidden="true" /> This month
        </span>
        <button className="link small" onClick={() => setTable(true)}>Show as table</button>
      </figcaption>
    </figure>
  );
}

/** Spending by category, largest first, with subcategories one click away. */
export function CategoryBars({ data, currency }: { data: CategoryPoint[]; currency: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(...data.map((d) => Number(d.amount)), 0) || 1;
  const total = data.reduce((a, d) => a + Number(d.amount), 0);

  if (table) {
    const rows = data.flatMap((d) => [
      [d.label, formatMoney(d.amount, currency), `${Math.round((Number(d.amount) / total) * 100)}%`],
      ...d.children.filter((c) => c.category !== d.category).map((c) => [`   ${c.label}`, formatMoney(c.amount, currency), ""]),
    ]);
    return (
      <figure className="chart">
        <ChartTable head={["Category", "Your share", "Of total"]} rows={rows} />
        <button className="link small" onClick={() => setTable(false)}>Show as chart</button>
      </figure>
    );
  }

  return (
    <figure className="chart">
      <ul className="hbars">
        {data.map((d) => {
          const v = Number(d.amount);
          const subs = d.children.filter((c) => c.category !== d.category);
          const expandable = subs.length > 0;
          const isOpen = open === d.category;
          return (
            <li key={d.category}>
              <div className="hbar-row" title={`${d.label}: ${formatMoney(v, currency)}, ${Math.round((v / total) * 100)}% of your spending`}>
                <button
                  className="hbar-name"
                  onClick={() => expandable && setOpen(isOpen ? null : d.category)}
                  aria-expanded={expandable ? isOpen : undefined}
                  disabled={!expandable}
                >
                  {expandable ? (isOpen ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />) : <span className="chev-space" />}
                  <CategoryIcon category={d.category} size={16} />
                  <span>{d.label}</span>
                </button>
                <span className="hbar-track">
                  <span className="hbar-area">
                    <span className="bar" style={{ width: `${(v / max) * 100}%` }} />
                    <span className="tip" style={{ left: `calc(${(v / max) * 100}% + 6px)` }}>{formatMoney(v, currency)}</span>
                  </span>
                </span>
              </div>
              {isOpen && (
                <ul className="hbars sub">
                  {d.children.map((c) => (
                    <li key={c.category} className="hbar-row" title={`${c.label}: ${formatMoney(c.amount, currency)}`}>
                      <span className="hbar-name sub-name">{c.category === d.category ? `${d.label} (general)` : c.label}</span>
                      <span className="hbar-track">
                        <span className="hbar-area">
                          <span className="bar thin" style={{ width: `${(Number(c.amount) / max) * 100}%` }} />
                          <span className="tip" style={{ left: `calc(${(Number(c.amount) / max) * 100}% + 6px)` }}>{formatMoney(c.amount, currency)}</span>
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <figcaption className="chart-foot">
        <span className="muted small">{data.some((d) => d.children.some((c) => c.category !== d.category)) ? "Select a category to see its subcategories." : ""}</span>
        <button className="link small" onClick={() => setTable(true)}>Show as table</button>
      </figcaption>
    </figure>
  );
}

function ChartTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <table className="shares chart-table">
      <thead>
        <tr>{head.map((h) => <th key={h}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}
