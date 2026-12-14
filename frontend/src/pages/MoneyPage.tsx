import { ChevronLeft, ChevronRight, FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { CATEGORY_TREE, setOwnCategories, type OwnCategory } from "../categories";
import { createOwnCategory, loadOwnCategories, useOwnCategories } from "../ownCategories";
import { CategoryBars } from "../components/Charts";
import ExpenseForm from "../components/ExpenseForm";
import { ExpenseDetail, ExpenseList } from "../components/Expenses";
import { useAppData } from "../components/Layout";
import Modal from "../components/Modal";
import { CategoryIcon } from "../icons";
import { formatMoney } from "../money";
import { CURRENCIES, INCOME_CATEGORIES, type Expense, type Income } from "../types";

interface Budget {
  id: number;
  category: string;
  label: string;
  amount: string;
  currency: string;
  spent: string;
  percent: number;
  missing_currencies: string[];
}
interface Summary {
  month: string;
  currency: string;
  total: string;
  personal: string;
  shared: string;
  previous_total: string;
  by_category: { category: string; label: string; amount: string }[];
  budgets: Budget[];
  upcoming_bills: { expense: number; description: string; your_share: string; currency: string; due: string; personal: boolean; group: number | null; group_name: string | null }[];
  skipped_currencies: string[];
  income: string;
  net: string;
}

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
const shiftMonth = (m: string, by: number) => {
  const d = new Date(`${m}-01T00:00:00`);
  d.setMonth(d.getMonth() + by);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** Splitly Money: what you really spent (personal + your share of groups), budgets, bills. */
export default function MoneyPage() {
  const { user } = useAuth();
  const { version, refresh, toast } = useAppData();
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState<Summary | null>(null);
  const [personal, setPersonal] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [modal, setModal] = useState<null | "add" | "categories" | { budget?: Budget | "new" } | { open: Expense } | { income?: Income | "new" }>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [s, p, inc] = await Promise.all([
        api<Summary>(`/money/summary/?month=${month}`),
        api<Expense[]>("/expenses/?personal=1"),
        api<Income[]>(`/income/?month=${month}`),
      ]);
      setData(s);
      setIncomes(inc);
      setPersonal(p.filter((e) => e.date.startsWith(month)));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your money summary.");
    }
  }, [month]);
  useEffect(() => {
    load();
  }, [load, version]);

  const changed = async () => {
    setModal(null);
    await refresh();
  };

  const total = Number(data?.total ?? 0);
  const prev = Number(data?.previous_total ?? 0);
  const personalPct = total > 0 ? (Number(data!.personal) / total) * 100 : 0;
  const isCurrent = month === thisMonth();

  return (
    <div className="page money">
      <div className="page-head">
        <div>
          <h1>Money</h1>
          <span className="sub">Everything you spent: your own spends plus your share of group expenses.</span>
        </div>
        <div className="head-actions">
          <Link className="btn" to="/money/import"><FileUp size={16} aria-hidden="true" /> Import statement</Link>
          <button className="btn" onClick={() => setModal({ income: "new" })}><Plus size={16} aria-hidden="true" /> Add income</button>
          <button className="btn primary" onClick={() => setModal("add")}>
            <Plus size={16} aria-hidden="true" /> Add personal expense
          </button>
        </div>
      </div>

      <div className="month-nav" role="group" aria-label="Month">
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <strong>{monthLabel(month)}</strong>
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month" disabled={isCurrent}><ChevronRight size={18} /></button>
        {!isCurrent && <button className="link small" onClick={() => setMonth(thisMonth())}>Back to this month</button>}
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Adding up your month…</p>}
      {data && (
        <>
          <section className="tally money-hero" aria-label="Spent this month">
            <span className="tally-label">You spent</span>
            <span className="tally-figure">{formatMoney(data.total, data.currency)}</span>
            <span className="muted small">
              {prev === 0
                ? "Nothing recorded the month before."
                : total === prev
                  ? "The same as the month before."
                  : `${formatMoney(Math.abs(total - prev), data.currency)} ${total > prev ? "more" : "less"} than ${monthLabel(shiftMonth(month, -1)).split(" ")[0]}.`}
            </span>
            {total > 0 && (
              <>
                {/* Thin segmented bar: one whole, two parts; names and amounts in the legend below. */}
                <div className="seg-bar" role="img" aria-label={`Personal ${formatMoney(data.personal, data.currency)}, your share of groups ${formatMoney(data.shared, data.currency)}`}>
                  {Number(data.personal) > 0 && <span className="seg personal" style={{ width: `${personalPct}%` }} />}
                  {Number(data.shared) > 0 && <span className="seg shared" style={{ width: `${100 - personalPct}%` }} />}
                </div>
                <div className="seg-legend">
                  <span><span className="key personal" aria-hidden="true" /> Personal {formatMoney(data.personal, data.currency)}</span>
                  <span><span className="key shared" aria-hidden="true" /> Your share of groups {formatMoney(data.shared, data.currency)}</span>
                </div>
              </>
            )}
            <div className="cashflow" aria-label="Cash flow this month">
              <div><span className="muted small">Money in</span><strong className="pos">{formatMoney(data.income, data.currency)}</strong></div>
              <div><span className="muted small">You spent</span><strong>{formatMoney(data.total, data.currency)}</strong></div>
              <div>
                <span className="muted small">{Number(data.net) >= 0 ? "Left over" : "Overspent"}</span>
                <strong className={Number(data.net) >= 0 ? "pos" : "neg"}>{formatMoney(Math.abs(Number(data.net)), data.currency)}</strong>
              </div>
            </div>
            {data.skipped_currencies.length > 0 && (
              <p className="muted small">Not included yet (no exchange rate): {data.skipped_currencies.join(", ")}.</p>
            )}
          </section>

          <div className="money-grid">
            <section>
              <h3>
                Budgets
                <span className="row-tight">
                  <button className="link" onClick={() => setModal("categories")}>Your categories</button>
                  <button className="link" onClick={() => setModal({ budget: "new" })}>Set a budget</button>
                </span>
              </h3>
              <div className="sheet">
                {data.budgets.length === 0 && (
                  <p className="empty-line">No budgets yet. Set a monthly limit for everything, or for a category like Food.</p>
                )}
                {data.budgets.map((b) => <BudgetRow key={b.id} b={b} onEdit={() => setModal({ budget: b })} onDelete={async () => {
                  await api(`/budgets/${b.id}/`, { method: "DELETE" });
                  toast(`Removed the ${b.label} budget`);
                  load();
                }} />)}
              </div>

              <h3>Coming up</h3>
              <div className="sheet">
                {data.upcoming_bills.length === 0 && <p className="empty-line">No repeating bills in the next 30 days.</p>}
                {data.upcoming_bills.map((b) => (
                  <div key={b.expense} className="person-row">
                    <span>
                      <strong className="block">{b.description}</strong>
                      <span className="muted small">
                        {new Date(b.due + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })},{" "}
                        {b.personal ? "personal" : b.group ? <Link className="link" to={`/groups/${b.group}`}>{b.group_name}</Link> : "with a friend"}
                      </span>
                    </span>
                    <span className="money-amt">{formatMoney(b.your_share, b.currency)}</span>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h3>By category</h3>
              <div className="sheet chart-card">
                {data.by_category.length === 0 ? (
                  <p className="empty-line">Nothing spent this month.</p>
                ) : (
                  <CategoryBars data={data.by_category.map((c) => ({ ...c, children: [] }))} currency={data.currency} />
                )}
              </div>
            </section>
          </div>

          <h3>Income in {monthLabel(month).split(" ")[0]}</h3>
          <div className="sheet">
            {incomes.length === 0 && <p className="empty-line">No income recorded this month. Add your salary or other money in to see what's left over.</p>}
            {incomes.map((i) => (
              <button key={i.id} className="person-row pick" onClick={() => setModal({ income: i })}>
                <span>
                  <strong className="block">{i.description}</strong>
                  <span className="muted small">{new Date(i.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, {i.category_label}</span>
                </span>
                <span className="money-amt pos">+{formatMoney(i.amount, i.currency)}</span>
              </button>
            ))}
          </div>

          <h3>Personal expenses in {monthLabel(month).split(" ")[0]}</h3>
          {personal.length === 0 ? (
            <div className="empty"><img className="empty-art" src="/empty-money.png" alt="" width="132" height="132" /><p>No personal expenses this month. Use “Add personal expense” for things only you paid for, like a haircut or cash spends.</p></div>
          ) : (
            <ExpenseList expenses={personal} onOpen={(e) => setModal({ open: e })} showGroup={false} />
          )}
        </>
      )}

      {modal === "add" && (
        <Modal title="Add a personal expense" onClose={() => setModal(null)} wide>
          <p className="muted small">Only you can see this. It counts towards your Money totals and budgets, not anyone's balance.</p>
          <ExpenseForm people={[user!]} groupId={null} personal onDone={changed} />
        </Modal>
      )}
      {modal === "categories" && (
        <Modal title="Your categories" onClose={() => { setModal(null); load(); }}>
          <OwnCategoriesManager />
        </Modal>
      )}
      {modal && typeof modal === "object" && "budget" in modal && (
        <Modal title={modal.budget === "new" ? "Set a monthly budget" : `Change the ${modal.budget!.label} budget`} onClose={() => setModal(null)}>
          <BudgetForm existing={modal.budget === "new" ? undefined : modal.budget} currency={data?.currency ?? user!.default_currency} taken={data?.budgets.map((b) => b.category) ?? []}
                      onDone={() => { setModal(null); load(); }} />
        </Modal>
      )}
      {modal && typeof modal === "object" && "income" in modal && (
        <Modal title={modal.income === "new" ? "Add income" : "Edit income"} onClose={() => setModal(null)}>
          <IncomeForm existing={modal.income === "new" ? undefined : modal.income} currency={user!.default_currency}
                      onDone={(msg) => { setModal(null); toast(msg); load(); }} />
        </Modal>
      )}
      {modal && typeof modal === "object" && "open" in modal && (
        <ExpenseDetail expense={modal.open} people={[user!]} onChanged={changed} onClose={() => setModal(null)} />
      )}
    </div>
  );
}

function BudgetRow({ b, onEdit, onDelete }: { b: Budget; onEdit: () => void; onDelete: () => void }) {
  const pct = b.percent;
  const state = pct > 100 ? "over" : pct >= 80 ? "near" : "ok";
  const left = Number(b.amount) - Number(b.spent);
  return (
    <div className="budget-row">
      <div className="budget-top">
        <span className="person">
          {b.category === "all" ? <span className="glyph" aria-hidden="true" /> : <CategoryIcon category={b.category} size={16} />}
          <strong>{b.label}</strong>
        </span>
        <span className="budget-actions">
          <button className="icon-btn" onClick={onEdit} aria-label={`Change the ${b.label} budget`}><Pencil size={15} /></button>
          <button className="icon-btn" onClick={onDelete} aria-label={`Remove the ${b.label} budget`}><Trash2 size={15} /></button>
        </span>
      </div>
      <div className={`meter ${state}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(pct, 100)} aria-label={`${b.label} budget used`}>
        <span style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <div className="budget-text small">
        <span>{formatMoney(b.spent, b.currency)} of {formatMoney(b.amount, b.currency)}</span>
        <span className={state === "over" ? "neg" : state === "near" ? "warn" : "muted"}>
          {state === "over" ? `Over by ${formatMoney(-left, b.currency)}` : `${formatMoney(left, b.currency)} left`}
        </span>
      </div>
      {b.missing_currencies.length > 0 && (
        <p className="muted small">Spends in {b.missing_currencies.join(", ")} aren't counted yet (no exchange rate).</p>
      )}
    </div>
  );
}

function BudgetForm({ existing, currency, taken, onDone }: { existing?: Budget; currency: string; taken: string[]; onDone: () => void }) {
  const [category, setCategory] = useState(existing?.category ?? (taken.includes("all") ? "__new__" : "all"));
  const [name, setName] = useState(""); // for a new category of your own
  const own = useOwnCategories();
  const [amount, setAmount] = useState(existing ? String(Number(existing.amount)) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (category === "__new__") await createOwnCategory(name, amount, currency);
      else await api("/budgets/", { method: "POST", body: { category, amount, currency: existing?.currency ?? currency } });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      <label>
        For
        <select value={category} onChange={(e) => setCategory(e.target.value)} disabled={!!existing}>
          <option value="__new__">+ A new category of my own</option>
          {(own.length > 0 || existing?.category.startsWith("my/")) && (
            <optgroup label="Your categories">
              {own.map((oc) => <option key={oc.key} value={oc.key} disabled={taken.includes(oc.key) && existing?.category !== oc.key}>{oc.name}</option>)}
            </optgroup>
          )}
          <optgroup label="Standard">
            <option value="all" disabled={taken.includes("all") && existing?.category !== "all"}>Everything I spend</option>
            {Object.entries(CATEGORY_TREE).map(([k, c]) => (
              <option key={k} value={k} disabled={taken.includes(k) && existing?.category !== k}>{c.label}</option>
            ))}
          </optgroup>
        </select>
      </label>
      {category === "__new__" && (
        <label>
          Category name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required placeholder="e.g. Pets, Gym, Gifts" />
          <span className="muted small">Only you see its name (others see "Other"). The limit counts your personal spends and your share of group expenses in it.</span>
        </label>
      )}
      <label>
        Monthly limit ({existing?.currency ?? currency})
        <input type="number" min="1" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy || !amount || (category === "__new__" && !name.trim())}>{busy ? "Saving…" : category === "__new__" ? "Add category and limit" : "Save budget"}</button>
    </form>
  );
}


function IncomeForm({ existing, currency, onDone }: { existing?: Income; currency: string; onDone: (msg: string) => void }) {
  const [description, setDescription] = useState(existing?.description ?? "");
  const [amount, setAmount] = useState(existing ? String(Number(existing.amount)) : "");
  const [cur, setCur] = useState(existing?.currency ?? currency);
  const [date, setDate] = useState(existing?.date ?? new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState(existing?.category ?? "salary");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = { description, amount, currency: cur, date, category, tags: existing?.tags ?? [] };
      if (existing) await api(`/income/${existing.id}/`, { method: "PUT", body });
      else await api("/income/", { method: "POST", body });
      onDone(existing ? "Income updated" : "Income added");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!existing || !confirm(`Delete "${existing.description}"?`)) return;
    await api(`/income/${existing.id}/`, { method: "DELETE" });
    onDone("Income deleted");
  };

  return (
    <form className="form" onSubmit={submit}>
      <label>
        What is it
        <input value={description} onChange={(e) => setDescription(e.target.value)} required autoFocus placeholder="December salary" />
      </label>
      <div className="row">
        <label>
          Currency
          <select value={cur} onChange={(e) => setCur(e.target.value)}>
            {(CURRENCIES.includes(cur) ? CURRENCIES : [cur, ...CURRENCIES]).map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="grow">
          Amount
          <input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label>
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
      </div>
      <label>
        Type
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {Object.entries(INCOME_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="btn primary" disabled={busy}>{busy ? "Saving…" : existing ? "Save changes" : "Add income"}</button>
        {existing && <button type="button" className="btn danger" onClick={remove}><Trash2 size={15} aria-hidden="true" /> Delete</button>}
      </div>
    </form>
  );
}

/** Add, rename and delete your own categories. Only you see their names; on shared expenses others see "Other". */
function OwnCategoriesManager() {
  const own = useOwnCategories();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const attempt = async (fn: () => Promise<void>) => {
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  };
  const add = () => attempt(async () => {
    await createOwnCategory(newName);
    setNewName("");
  });
  const rename = (oc: OwnCategory) => attempt(async () => {
    const saved = await api<OwnCategory>(`/my-categories/${oc.id}/`, { method: "PATCH", body: { name } });
    setOwnCategories(own.map((x) => (x.id === oc.id ? saved : x)));
    setEditing(null);
  });
  const remove = (oc: OwnCategory) => attempt(async () => {
    if (!confirm(`Delete "${oc.name}"? Its expenses move to General${oc.budget ? " and its monthly limit is removed" : ""}.`)) return;
    await api(`/my-categories/${oc.id}/`, { method: "DELETE" });
    await loadOwnCategories();
  });
  return (
    <div className="form">
      <p className="muted small">Only you see these names. On shared expenses, everyone else sees "Other". Set a limit for any of them with "Set a budget".</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (newName.trim()) add(); }}>
        <input className="grow" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} placeholder="New category, e.g. Pets" aria-label="New category name" />
        <button className="btn" disabled={!newName.trim()}>Add</button>
      </form>
      {own.length === 0 && <p className="empty-line">None yet.</p>}
      <div className="sheet">
        {own.map((oc) => (
          <div key={oc.id} className="person-row">
            {editing === oc.id ? (
              <form className="row grow" onSubmit={(e) => { e.preventDefault(); if (name.trim()) rename(oc); }}>
                <input className="grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus aria-label={`New name for ${oc.name}`} />
                <button className="btn small" disabled={!name.trim()}>Save</button>
                <button type="button" className="link small" onClick={() => setEditing(null)}>Cancel</button>
              </form>
            ) : (
              <>
                <span className="person"><CategoryIcon category={oc.key} size={16} />
                  <span><strong className="block">{oc.name}</strong>
                    <span className="muted small">{oc.budget ? `Limit ${formatMoney(oc.budget.amount, oc.budget.currency)} a month` : "No limit"}</span></span>
                </span>
                <span className="budget-actions">
                  <button className="icon-btn" onClick={() => { setEditing(oc.id); setName(oc.name); }} aria-label={`Rename ${oc.name}`}><Pencil size={15} /></button>
                  <button className="icon-btn" onClick={() => remove(oc)} aria-label={`Delete ${oc.name}`}><Trash2 size={15} /></button>
                </span>
              </>
            )}
          </div>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
