import { CATEGORY_TREE, isMyCategory, isOwnCategory } from "../categories";
import { createOwnCategory, useOwnCategories } from "../ownCategories";
import { Repeat } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { centsToString, formatMoney, previewItemized, previewSplit } from "../money";
import { CURRENCIES, type Expense, type Group, type Item, type RepeatInterval, type SplitType, type User } from "../types";
import { useSubmit } from "./PeopleForms";

const SPLIT_LABELS: Record<SplitType, { label: string; hint: string; unit: string }> = {
  equal: { label: "Equally", hint: "Everyone ticked pays the same.", unit: "" },
  exact: { label: "Exact amounts", hint: "Type what each person owes.", unit: "amount" },
  percent: { label: "Percentages", hint: "Must add up to 100%.", unit: "%" },
  shares: { label: "Shares", hint: "e.g. 2 shares vs 1 share.", unit: "shares" },
  adjustment: { label: "Adjustment", hint: "Extra per person; the rest is split equally.", unit: "+ extra" },
  itemized: { label: "Itemized", hint: "List the items and who had each. Tax, tip or discount is shared in proportion.", unit: "" },
};

const today = () => new Date().toISOString().slice(0, 10);

interface Props {
  people: User[];
  groupId: number | null;
  /** The group, so a new expense starts with the group's default split. */
  group?: Group;
  /** Edit this expense. */
  existing?: Expense;
  /** Start a new expense from this one's details (Duplicate). */
  copyOf?: Expense;
  /** A private spend (Splitly Money): only you, no split. */
  personal?: boolean;
  /** Keep copyOf's date (moving a spend into a group) instead of today's (Duplicate). */
  keepDate?: boolean;
  onDone: (e: Expense) => void;
}

export default function ExpenseForm({ people, groupId, group, existing, copyOf, personal: personalProp, keepDate, onDone }: Props) {
  const { user: me } = useAuth();
  const defaultCurrency = me?.default_currency ?? "INR";
  const base = existing ?? copyOf;
  const personal = personalProp ?? base?.is_personal ?? false;
  const [tagText, setTagText] = useState((base?.tags ?? []).join(", "));
  // A new expense in a group with a default split starts from that split.
  const groupDefault = !base && group && group.default_split_type !== "equal" ? group : undefined;
  const [description, setDescription] = useState(base?.description ?? "");
  const [cost, setCost] = useState(base ? String(Number(base.cost)) : "");
  const [currency, setCurrency] = useState(base?.currency ?? defaultCurrency);
  const [date, setDate] = useState(existing?.date ?? (keepDate && copyOf ? copyOf.date : today())); // a duplicate is dated today
  const [category, setCategory] = useState(base?.category ?? "general");
  const own = useOwnCategories();
  const [newCat, setNewCat] = useState<string | null>(null); // typing a new category's name
  const [newCatError, setNewCatError] = useState("");
  const addCategory = async () => {
    if (!newCat?.trim()) return;
    try {
      const made = await createOwnCategory(newCat);
      setCategory(made.key);
      setCategoryTouched(true);
      setNewCat(null);
      setNewCatError("");
    } catch (err) {
      setNewCatError(err instanceof Error ? err.message : "Could not add it.");
    }
  };
  const [notes, setNotes] = useState(base?.notes ?? "");
  const [splitType, setSplitType] = useState<SplitType>(base?.split_type ?? groupDefault?.default_split_type ?? "equal");
  const [repeat, setRepeat] = useState<RepeatInterval>(existing?.repeat_interval ?? "never");
  const [reminderDays, setReminderDays] = useState<number>(existing?.bill_reminder_days ?? 3);

  // Who is part of the split, and the typed value for each (%, shares, amount...).
  const [included, setIncluded] = useState<Set<number>>(() =>
    base?.shares.length ? new Set(base.shares.filter((s) => Number(s.owed_share) > 0).map((s) => s.user.id)) : new Set(people.map((p) => p.id)),
  );
  const [values, setValues] = useState<Record<number, string>>(() =>
    groupDefault
      ? Object.fromEntries(Object.entries(groupDefault.default_split).map(([id, v]) => [Number(id), v ?? ""]))
      : Object.fromEntries((base?.shares ?? []).map((s) => [s.user.id, s.split_value ? String(Number(s.split_value)) : ""])),
  );
  const [items, setItems] = useState<Item[]>(() =>
    base?.items?.length
      ? base.items.map((i) => ({ ...i, price: String(Number(i.price)) }))
      : [{ name: "", price: "", users: people.map((p) => p.id) }],
  );

  const basePayers = base?.shares.filter((s) => Number(s.paid_share) > 0) ?? [];
  const [payerMode, setPayerMode] = useState<number | "multiple">(
    basePayers.length > 1 ? "multiple" : (basePayers[0]?.user.id ?? me!.id),
  );
  const [payerAmounts, setPayerAmounts] = useState<Record<number, string>>(() =>
    Object.fromEntries(basePayers.map((s) => [s.user.id, String(Number(s.paid_share))])),
  );

  // Smart category: until the person picks one, guess from the description (their history first, then keywords).
  const [categoryTouched, setCategoryTouched] = useState(!!base);
  const [suggested, setSuggested] = useState(false);
  useEffect(() => {
    if (categoryTouched || description.trim().length < 3) return;
    const t = setTimeout(() => {
      api<{ category: string | null }>(`/categories/suggest/?q=${encodeURIComponent(description.trim())}${personal ? "&personal=1" : ""}`)
        .then((r) => {
          if (r.category) {
            setCategory(r.category);
            setSuggested(true);
          }
        })
        .catch(() => undefined);
    }, 350);
    return () => clearTimeout(t);
  }, [description, categoryTouched]);

  const { busy, error, run } = useSubmit();

  const preview = useMemo(() => {
    if (splitType === "itemized") return previewItemized(cost, items);
    const m = new Map<number, string>();
    for (const id of included) m.set(id, values[id] ?? "");
    return previewSplit(splitType, cost, m);
  }, [splitType, cost, included, values, items]);
  const itemsTotal = items.reduce((a, i) => a + Math.round(Number(i.price || 0) * 100), 0);
  const setItem = (idx: number, patch: Partial<Item>) => setItems(items.map((it, j) => (j === idx ? { ...it, ...patch } : it)));
  const toggleItemUser = (idx: number, uid: number) => {
    const u = items[idx].users;
    setItem(idx, { users: u.includes(uid) ? u.filter((x) => x !== uid) : [...u, uid] });
  };

  const payerTotal = Object.values(payerAmounts).reduce((a, v) => a + Math.round(Number(v || 0) * 100), 0);
  const costCents = Math.round(Number(cost || 0) * 100);
  const payerError = payerMode === "multiple" && payerTotal !== costCents ? `Paid amounts add up to ${centsToString(payerTotal)}, not ${centsToString(costCents)}.` : null;

  const toggle = (id: number) => {
    const next = new Set(included);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setIncluded(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const tags = tagText.split(/[,#]/).map((t) => t.trim()).filter(Boolean);
      if (personal) {
        const body = { is_personal: true, description, cost, currency, date, category, notes, tags,
          repeat_interval: repeat, bill_reminder_days: repeat === "never" ? null : reminderDays || null };
        const saved = existing
          ? await api<Expense>(`/expenses/${existing.id}/`, { method: "PUT", body })
          : await api<Expense>("/expenses/", { method: "POST", body });
        onDone(saved);
        return;
      }
      const body: Record<string, unknown> = {
        tags,
        group: groupId,
        description,
        cost,
        currency,
        date,
        category,
        notes,
        split_type: splitType,
        repeat_interval: repeat,
        bill_reminder_days: repeat === "never" ? null : reminderDays || null,
      };
      if (splitType === "itemized") {
        body.items = items.map((i, n) => ({ name: i.name.trim() || `Item ${n + 1}`, price: i.price, users: i.users }));
      } else {
        body.splits = [...included].map((id) => ({ user: id, value: splitType === "equal" ? null : values[id] || "0" }));
      }
      if (payerMode === "multiple") {
        body.payers = Object.entries(payerAmounts)
          .filter(([, v]) => Number(v) > 0)
          .map(([id, v]) => ({ user: Number(id), amount: v }));
      } else {
        body.paid_by = payerMode;
      }
      const saved = existing
        ? await api<Expense>(`/expenses/${existing.id}/`, { method: "PUT", body })
        : await api<Expense>("/expenses/", { method: "POST", body });
      onDone(saved);
    });
  };

  const unit = SPLIT_LABELS[splitType].unit;
  const canSave = !busy && description.trim() !== "" && (personal ? Number(cost) > 0 : !preview.error && !payerError);

  return (
    <form onSubmit={submit} className="form expense-form">
      <div className="row">
        <label className="grow">
          Description
          <input value={description} onChange={(e) => setDescription(e.target.value)} required autoFocus placeholder="Dinner at the beach" />
        </label>
        <label>
          <span>
            Category{suggested && <span className="hint"> (suggested)</span>}
          </span>
          <select value={category} onChange={(e) => {
            if (e.target.value === "__new__") { setNewCat(""); return; }
            setCategory(e.target.value); setCategoryTouched(true); setSuggested(false);
          }}>
            {/* Someone else's own category: keep it as it is, shown as "Other" (its name is private to them). */}
            {isOwnCategory(category) && !isMyCategory(category) && <option value={category}>Other</option>}
            <optgroup label="Your categories (only you see their names)">
              {own.map((oc) => <option key={oc.key} value={oc.key}>{oc.name}</option>)}
              <option value="__new__">+ New category…</option>
            </optgroup>
            {Object.entries(CATEGORY_TREE).map(([k, c]) =>
              Object.keys(c.children).length === 0 ? (
                <option key={k} value={k}>{c.label}</option>
              ) : (
                <optgroup key={k} label={c.label}>
                  <option value={k}>{c.label} (general)</option>
                  {Object.entries(c.children).map(([ck, cl]) => (
                    <option key={ck} value={`${k}/${ck}`}>{cl}</option>
                  ))}
                </optgroup>
              ),
            )}
          </select>
        </label>
        {newCat !== null && (
          <span className="new-cat">
            <input value={newCat} onChange={(e) => setNewCat(e.target.value)} maxLength={40} placeholder="New category, e.g. Pets" aria-label="New category name" autoFocus
                   onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCategory(); } }} />
            <button type="button" className="btn small" onClick={addCategory} disabled={!newCat.trim()}>Add</button>
            <button type="button" className="link small" onClick={() => { setNewCat(null); setNewCatError(""); }}>Cancel</button>
            {newCatError && <span className="error small">{newCatError}</span>}
          </span>
        )}
      </div>
      <div className="row">
        <label>
          Currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="grow">
          Amount
          <input type="number" inputMode="decimal" min="0.01" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} required placeholder="0.00" />
        </label>
        <label>
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
      </div>

      {!personal && (
        <>
      <fieldset>
        <legend>Paid by</legend>
        <select value={String(payerMode)} onChange={(e) => setPayerMode(e.target.value === "multiple" ? "multiple" : Number(e.target.value))}>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id === me!.id ? "You" : p.name}
            </option>
          ))}
          <option value="multiple">Multiple people</option>
        </select>
        {payerMode === "multiple" && (
          <div className="split-table">
            {people.map((p) => (
              <div className="split-row" key={p.id}>
                <span className="grow">{p.id === me!.id ? "You" : p.name}</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={payerAmounts[p.id] ?? ""}
                  onChange={(e) => setPayerAmounts({ ...payerAmounts, [p.id]: e.target.value })}
                />
              </div>
            ))}
            {payerError && <p className="error small">{payerError}</p>}
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>Split</legend>
        <div className="tabs">
          {(Object.keys(SPLIT_LABELS) as SplitType[]).map((t) => (
            <button type="button" key={t} className={`tab ${splitType === t ? "active" : ""}`} onClick={() => setSplitType(t)}>
              {SPLIT_LABELS[t].label}
            </button>
          ))}
        </div>
        <p className="muted small">
          {SPLIT_LABELS[splitType].hint}
          {groupDefault && splitType === groupDefault.default_split_type && " (This group's default.)"}
        </p>
        {splitType === "itemized" && (
          <div className="items">
            {items.map((it, idx) => (
              <div className="item" key={idx}>
                <div className="row">
                  <input className="grow" placeholder={`Item ${idx + 1}`} value={it.name} onChange={(e) => setItem(idx, { name: e.target.value })} aria-label={`Item ${idx + 1} name`} />
                  <input className="price" type="number" step="0.01" min="0" placeholder="0.00" value={it.price} onChange={(e) => setItem(idx, { price: e.target.value })} aria-label={`Item ${idx + 1} price`} />
                  <button type="button" className="icon-btn" aria-label={`Remove item ${idx + 1}`} disabled={items.length === 1} onClick={() => setItems(items.filter((_, j) => j !== idx))}>×</button>
                </div>
                <div className="chips">
                  {people.map((p) => (
                    <button type="button" key={p.id} className={`chip ${it.users.includes(p.id) ? "on" : ""}`} onClick={() => toggleItemUser(idx, p.id)} aria-pressed={it.users.includes(p.id)}>
                      {p.id === me!.id ? "You" : p.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <button type="button" className="link" onClick={() => setItems([...items, { name: "", price: "", users: people.map((p) => p.id) }])}>+ Add item</button>
            <p className="muted small">
              Items: {formatMoney(itemsTotal / 100, currency)}
              {costCents > 0 && itemsTotal > 0 && costCents !== itemsTotal &&
                ` · ${costCents > itemsTotal ? "tax/tip" : "discount"} ${formatMoney(Math.abs(costCents - itemsTotal) / 100, currency)} shared in proportion`}
            </p>
          </div>
        )}
        <div className="split-table">
          {people.map((p) => {
            const on = splitType === "itemized" ? preview.owed.has(p.id) : included.has(p.id);
            const owed = preview.owed.get(p.id);
            return (
              <div className={`split-row ${on ? "" : "off"}`} key={p.id}>
                <label className="check">
                  {splitType !== "itemized" && <input type="checkbox" checked={on} onChange={() => toggle(p.id)} />}
                  {p.id === me!.id ? "You" : p.name}
                </label>
                {splitType !== "equal" && splitType !== "itemized" && on && (
                  <span className="value-input">
                    <input
                      type="number"
                      step={splitType === "shares" ? "1" : "0.01"}
                      min="0"
                      placeholder="0"
                      value={values[p.id] ?? ""}
                      onChange={(e) => setValues({ ...values, [p.id]: e.target.value })}
                    />
                    <span className="muted small">{unit}</span>
                  </span>
                )}
                <span className="owed">{on && owed !== undefined ? formatMoney(owed / 100, currency) : "—"}</span>
              </div>
            );
          })}
        </div>
        {preview.error && cost && <p className="error small">{preview.error}</p>}
      </fieldset>
        </>
      )}

      <label>
        Tags (optional)
        <input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="office, goa-trip" autoComplete="off" />
        <span className="muted small">Separate with commas. Search for a tag with #, e.g. #office.</span>
      </label>
      <div className="row">
        <label className="grow">
          Notes
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </label>
        <label>
          Repeat
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatInterval)}>
            <option value="never">Never</option>
            <option value="weekly">Every week</option>
            <option value="monthly">Every month</option>
            <option value="yearly">Every year</option>
          </select>
        </label>
      </div>
      {repeat !== "never" && (
        <p className="muted small">
          <Repeat size={14} aria-hidden="true" className="inline-icon" /> A copy will be added automatically every {repeat.replace("ly", "")}, starting from the date above.
        </p>
      )}
      {repeat !== "never" && (
        <label className="inline-select">
          Email everyone before it's due
          <select value={reminderDays} onChange={(e) => setReminderDays(Number(e.target.value))}>
            <option value={0}>No reminder</option>
            <option value={1}>1 day before</option>
            <option value={2}>2 days before</option>
            <option value={3}>3 days before</option>
            <option value={5}>5 days before</option>
            <option value={7}>A week before</option>
          </select>
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={!canSave}>
        {busy ? "Saving…" : existing ? "Save changes" : "Add expense"}
      </button>
    </form>
  );
}
