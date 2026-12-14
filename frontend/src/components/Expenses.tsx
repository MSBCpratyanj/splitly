import { Copy, FileText, Lock, MessageCircle, Paperclip, Pencil, Repeat, Trash2, Users } from "lucide-react";
import { CategoryIcon } from "../icons";
import { useEffect, useRef, useState } from "react";
import { api, apiBlob, apiUpload } from "../api";
import { useAuth } from "../auth";
import { formatMoney } from "../money";
import { categoryLabel } from "../categories";
import { templateExpense, type Comment, type Expense, type User } from "../types";
import ExpenseForm from "./ExpenseForm";
import { useAppData } from "./Layout";
import Modal from "./Modal";
import SplitWithDialog from "./SplitWithDialog";
import { useSubmit } from "./PeopleForms";

const monthLabel = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" });
const dateParts = (d: string) => {
  const dt = new Date(d + "T00:00:00");
  return { day: dt.getDate(), mon: dt.toLocaleDateString("en-IN", { month: "short" }) };
};

function payerText(e: Expense, meId: number) {
  const payers = e.shares.filter((s) => Number(s.paid_share) > 0);
  if (payers.length !== 1) return `${payers.length} people paid ${formatMoney(e.cost, e.currency)}`;
  const who = payers[0].user.id === meId ? "You" : payers[0].user.name;
  return `${who} paid ${formatMoney(e.cost, e.currency)}`;
}

function paymentText(e: Expense, meId: number) {
  const from = e.shares.find((s) => Number(s.paid_share) > 0)?.user;
  const to = e.shares.find((s) => Number(s.owed_share) > 0)?.user;
  const n = (u?: User, start = true) => (u?.id === meId ? (start ? "You" : "you") : (u?.name ?? "Someone"));
  return `${n(from)} paid ${n(to, false)}`;
}

/** Ledger lines grouped by month. In a group's own page, pass showGroup={false}. */
export function ExpenseList({ expenses, onOpen, showGroup = true }: { expenses: Expense[]; onOpen: (e: Expense) => void; showGroup?: boolean }) {
  const { user } = useAuth();
  if (expenses.length === 0) return <div className="empty"><img className="empty-art" src="/empty-expenses.png" alt="" width="132" height="132" /><p>No expenses yet. Use “Add expense” to record the first one.</p></div>;
  let lastMonth = "";
  return (
    <ul className="expense-list">
      {expenses.map((e) => {
        const month = monthLabel(e.date);
        const header = month !== lastMonth ? <li className="month" key={`m-${month}`}>{month}</li> : null;
        lastMonth = month;
        const net = Number(e.my_net);
        const { day, mon } = dateParts(e.date);
        const label = e.is_payment ? paymentText(e, user!.id) : e.description;
        return [
          header,
          <li
            key={e.id}
            className={`expense ${e.is_payment ? "payment" : ""} ${e.deleted_at ? "deleted" : ""}`}
            onClick={() => onOpen(e)}
            tabIndex={0}
            role="button"
            aria-label={`${label}, ${formatMoney(e.cost, e.currency)}, ${mon} ${day}${e.deleted_at ? ", deleted" : ""}`}
            onKeyDown={(k) => (k.key === "Enter" || k.key === " ") && (k.preventDefault(), onOpen(e))}
          >
            <span className="date" aria-hidden="true">
              <span className="mon">{mon}</span>
              <span className="day">{day}</span>
            </span>
            <span className="cat" aria-hidden="true"><CategoryIcon category={e.category} payment={e.is_payment} /></span>
            <span className="desc">
              <strong>{label}</strong>
              <span className="meta">
                {!e.is_payment && !e.is_personal && <span>{payerText(e, user!.id)}</span>}
                {e.is_personal && <span className="meta-icon"><Lock size={12} aria-hidden="true" /> Personal</span>}
                {e.tags?.map((t) => <span key={t} className="tag-chip">#{t}</span>)}
                {showGroup && e.group_name && <span>{e.group_name}</span>}
                {e.comment_count > 0 && <span title="Comments" className="meta-icon"><MessageCircle size={13} aria-hidden="true" /> {e.comment_count}</span>}
                {e.has_receipt && <span title="Has a receipt" className="meta-icon"><Paperclip size={13} aria-hidden="true" /> receipt</span>}
                {e.next_repeat_date && <span title="Repeats" className="meta-icon"><Repeat size={13} aria-hidden="true" /> {e.repeat_interval}</span>}
                {e.deleted_at && <span className="neg">Deleted</span>}
              </span>
            </span>
            {e.is_personal ? (
              <span className="net">
                <span className="small muted">you spent</span>
                <strong>{formatMoney(e.cost, e.currency)}</strong>
              </span>
            ) : e.is_payment ? (
              <span className="net muted">
                <span className="small">payment</span>
                <strong>{formatMoney(e.cost, e.currency)}</strong>
              </span>
            ) : (
              <span className={`net ${net > 0 ? "pos" : net < 0 ? "neg" : "muted"}`}>
                <span className="small">{net > 0 ? "you lent" : net < 0 ? "you borrowed" : "not involved"}</span>
                {net !== 0 && <strong>{formatMoney(Math.abs(net), e.currency)}</strong>}
              </span>
            )}
          </li>,
        ];
      })}
    </ul>
  );
}

export function ExpenseDetail({ expense, people, onChanged, onClose }: { expense: Expense; people: User[]; onChanged: () => void; onClose: () => void }) {
  const { user } = useAuth();
  const { toast, refresh } = useAppData();
  const [mode, setMode] = useState<"view" | "edit" | "copy" | "share">("view");
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState("");
  const { busy, error, run } = useSubmit();

  useEffect(() => {
    api<Comment[]>(`/expenses/${expense.id}/comments/`).then(setComments).catch(() => undefined);
  }, [expense.id]);

  if (mode === "share") {
    return (
      <SplitWithDialog
        title="Share this expense"
        template={templateExpense({ description: expense.description, cost: expense.cost, currency: expense.currency,
          date: expense.date, category: expense.category, notes: expense.notes, tags: expense.tags })}
        onClose={onClose}
        onDone={async (shared) => {
          await api(`/expenses/${expense.id}/convert-shared/`, { method: "POST", body: { expense: shared.id } });
          onChanged();
          toast(`Moved "${shared.description}" to ${shared.group_name ?? "a shared expense"}`);
        }}
      />
    );
  }

  if (mode === "edit" && expense.is_payment) {
    return (
      <Modal title="Edit payment" onClose={onClose}>
        <SettleUpForm people={people} groupId={expense.group} existing={expense} onDone={() => { onChanged(); toast("Payment updated"); }} />
      </Modal>
    );
  }

  if (mode !== "view") {
    return (
      <Modal title={mode === "edit" ? "Edit expense" : "Duplicate expense"} onClose={onClose} wide>
        {mode === "copy" && <p className="muted small">A new expense with the same details. Change what's different, then add it.</p>}
        <ExpenseForm
          people={people}
          groupId={expense.group}
          existing={mode === "edit" ? expense : undefined}
          copyOf={mode === "copy" ? expense : undefined}
          onDone={(saved) => {
            onChanged();
            if (mode === "copy") toast(`Added "${saved.description}"`);
          }}
        />
      </Modal>
    );
  }

  // No "are you sure?": delete straight away and offer Undo for a few seconds.
  const del = () =>
    run(async () => {
      await api(`/expenses/${expense.id}/`, { method: "DELETE" });
      onChanged();
      toast(expense.is_payment ? "Payment deleted" : `Deleted "${expense.description}"`, {
        label: "Undo",
        run: () => {
          api(`/expenses/${expense.id}/restore/`, { method: "POST" })
            .then(() => {
              toast("Restored");
              return refresh();
            })
            .catch((e) => toast(e instanceof Error ? e.message : "Could not undo."));
        },
      });
    });
  const restore = () =>
    run(async () => {
      await api(`/expenses/${expense.id}/restore/`, { method: "POST" });
      onChanged();
    });
  const addComment = () =>
    run(async () => {
      const c = await api<Comment>(`/expenses/${expense.id}/comments/`, { method: "POST", body: { text } });
      setComments([...comments, c]);
      setText("");
    });

  return (
    <Modal title={expense.is_payment ? "Payment" : expense.description} onClose={onClose} wide>
      <div className="detail-top">
        <span className="big-icon"><CategoryIcon category={expense.category} payment={expense.is_payment} size={26} /></span>
        <div>
          <div className="big-amount">{formatMoney(expense.cost, expense.currency)}</div>
          <div className="muted small">
            Added by {expense.created_by.id === user!.id ? "you" : expense.created_by.name} on {new Date(expense.created_at).toLocaleDateString("en-IN")}
            {expense.group_name ? `, in ${expense.group_name}` : ""}. {categoryLabel(expense.category)}
          </div>
          {expense.deleted_at && <div className="error small">Deleted on {new Date(expense.deleted_at).toLocaleDateString("en-IN")}</div>}
        </div>
      </div>
      <table className="shares">
        <thead>
          <tr>
            <th>Person</th>
            <th>Paid</th>
            <th>Owes</th>
            <th>Net</th>
          </tr>
        </thead>
        <tbody>
          {expense.shares.map((s) => {
            const net = Number(s.paid_share) - Number(s.owed_share);
            return (
              <tr key={s.user.id}>
                <td>{s.user.id === user!.id ? "You" : s.user.name}</td>
                <td>{formatMoney(s.paid_share, expense.currency)}</td>
                <td>{formatMoney(s.owed_share, expense.currency)}</td>
                <td className={net > 0 ? "pos" : net < 0 ? "neg" : ""}>{formatMoney(net, expense.currency)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {expense.notes && <p className="notes">{expense.notes}</p>}
      {expense.next_repeat_date && (
        <p className="muted small">
          <Repeat size={14} aria-hidden="true" className="inline-icon" /> Repeats {expense.repeat_interval}. Next copy on {new Date(expense.next_repeat_date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.
        </p>
      )}
      {!expense.is_payment && <Receipt expense={expense} readOnly={!!expense.deleted_at} />}

      <div className="actions">
        {expense.deleted_at ? (
          <button className="btn" onClick={restore} disabled={busy}>
            Restore
          </button>
        ) : (
          <>
            {expense.is_payment && (
              <button className="btn" onClick={() => setMode("edit")}>
                <Pencil size={15} aria-hidden="true" /> Edit payment
              </button>
            )}
            {!expense.is_payment && (
              <>
                <button className="btn" onClick={() => setMode("edit")}>
                  <Pencil size={15} aria-hidden="true" /> Edit
                </button>
                <button className="btn" onClick={() => setMode("copy")}>
                  <Copy size={15} aria-hidden="true" /> Duplicate
                </button>
                {expense.is_personal && (
                  <button className="btn" onClick={() => setMode("share")} title="Split it with a group or friend instead">
                    <Users size={15} aria-hidden="true" /> Was this shared?
                  </button>
                )}
              </>
            )}
            <button className="btn danger" onClick={del} disabled={busy}>
              <Trash2 size={15} aria-hidden="true" /> Delete
            </button>
          </>
        )}
      </div>
      {error && <p className="error">{error}</p>}

      <History expenseId={expense.id} />

      <h3>Comments</h3>
      <ul className="comments">
        {comments.length === 0 && <li className="muted small">No comments yet.</li>}
        {comments.map((c) => (
          <li key={c.id}>
            <strong>{c.user.id === user!.id ? "You" : c.user.name}</strong> <span className="muted small">{new Date(c.created_at).toLocaleString("en-IN")}</span>
            <div>{c.text}</div>
          </li>
        ))}
      </ul>
      <div className="row">
        <input className="grow" placeholder="Add a comment" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && text.trim() && addComment()} />
        <button className="btn" disabled={!text.trim() || busy} onClick={addComment}>
          Post
        </button>
      </div>
    </Modal>
  );
}

export interface SettleSuggestion {
  from_user: number;
  to_user: number;
  amount: string;
  currency: string;
}

/** Record a payment, or (with `existing`) correct one that was recorded wrongly. */
export function SettleUpForm({ people, groupId, suggestion, existing, onDone }: {
  people: User[]; groupId: number | null; suggestion?: SettleSuggestion; existing?: Expense; onDone: () => void;
}) {
  const { user: me } = useAuth();
  const others = people.filter((p) => p.id !== me!.id);
  const paidBy = existing?.shares.find((s) => Number(s.paid_share) > 0)?.user.id;
  const paidTo = existing?.shares.find((s) => Number(s.owed_share) > 0)?.user.id;
  const [from, setFrom] = useState(paidBy ?? suggestion?.from_user ?? me!.id);
  const [to, setTo] = useState(paidTo ?? suggestion?.to_user ?? others[0]?.id);
  const [amount, setAmount] = useState(existing ? String(Number(existing.cost)) : suggestion ? String(Number(suggestion.amount)) : "");
  const [currency, setCurrency] = useState(existing?.currency ?? suggestion?.currency ?? "INR");
  const [date, setDate] = useState(existing?.date ?? new Date().toISOString().slice(0, 10));
  const { busy, error, run } = useSubmit();

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const body = { group: groupId, from_user: from, to_user: to, amount, currency, date, notes: existing?.notes ?? "" };
          if (existing) await api(`/expenses/${existing.id}/`, { method: "PUT", body });
          else await api("/payments/", { method: "POST", body });
          onDone();
        });
      }}
    >
      <div className="row">
        <label className="grow">
          Who paid
          <select value={from} onChange={(e) => setFrom(Number(e.target.value))}>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === me!.id ? "You" : p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grow">
          Paid to
          <select value={to} onChange={(e) => setTo(Number(e.target.value))}>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === me!.id ? "You" : p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row">
        <label>
          Currency
          <input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} maxLength={3} />
        </label>
        <label className="grow">
          Amount
          <input type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus />
        </label>
      </div>
      <label>
        Date
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <p className="muted small">This only records a payment you made outside Splitly, such as cash or UPI. No money is moved.</p>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy || from === to}>
        {busy ? "Saving…" : existing ? "Save changes" : "Record payment"}
      </button>
    </form>
  );
}

/** Shows, uploads and removes an expense's receipt. The file comes through the API so it stays private. */
function Receipt({ expense, readOnly }: { expense: Expense; readOnly: boolean }) {
  const [has, setHas] = useState(expense.has_receipt);
  const [name, setName] = useState(expense.receipt_name);
  const [url, setUrl] = useState<string | null>(null);
  const [isPdf, setIsPdf] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { busy, error, run } = useSubmit();

  useEffect(() => {
    if (!has) {
      setUrl(null);
      return;
    }
    let objectUrl: string | null = null;
    apiBlob(`/expenses/${expense.id}/receipt/`)
      .then((b) => {
        objectUrl = URL.createObjectURL(b);
        setIsPdf(b.type === "application/pdf");
        setUrl(objectUrl);
      })
      .catch(() => setUrl(null));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [has, name, expense.id]);

  const upload = (f: File) =>
    run(async () => {
      const saved = await apiUpload<Expense>(`/expenses/${expense.id}/receipt/`, f);
      setHas(saved.has_receipt);
      setName(saved.receipt_name);
    });

  const remove = () =>
    run(async () => {
      await api(`/expenses/${expense.id}/receipt/`, { method: "DELETE" });
      setHas(false);
      setName("");
    });

  return (
    <div className="receipt">
      <h3>Receipt</h3>
      {has && url && (
        isPdf ? (
          <a href={url} target="_blank" rel="noreferrer" className="btn small"><FileText size={15} aria-hidden="true" /> Open {name || "receipt"} (PDF)</a>
        ) : (
          <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Receipt for ${expense.description}`} /></a>
        )
      )}
      {!has && <p className="muted small">No receipt attached.</p>}
      {!readOnly && (
        <div className="row">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden
                 onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
          <button type="button" className="btn small" disabled={busy} onClick={() => fileRef.current?.click()}>
            {!busy && !has && <Paperclip size={15} aria-hidden="true" />}
            {busy ? "Uploading…" : has ? "Replace" : "Attach receipt"}
          </button>
          {has && <button type="button" className="btn small danger" disabled={busy} onClick={remove}>Remove</button>}
          <span className="muted small">JPG, PNG, WEBP or PDF, up to 5 MB</span>
        </div>
      )}
      {error && <p className="error small">{error}</p>}
    </div>
  );
}


interface Revision {
  id: number;
  action: "created" | "updated" | "deleted" | "restored";
  user: string;
  changes: { field: string; old: string; new: string }[];
  created_at: string;
}

/** Who added, changed, deleted or restored this expense, and exactly what changed. */
function History({ expenseId }: { expenseId: number }) {
  const [items, setItems] = useState<Revision[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) api<Revision[]>(`/expenses/${expenseId}/history/`).then(setItems).catch(() => setItems([]));
  }, [open, expenseId]);
  const verb = { created: "added this", updated: "changed", deleted: "deleted this", restored: "restored this" };
  return (
    <div className="history">
      <button className="link history-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Hide history" : "Show history"}
      </button>
      {open && (
        <ul>
          {items === null && <li className="muted small">Loading…</li>}
          {items?.length === 0 && <li className="muted small">No history recorded.</li>}
          {items?.map((r) => (
            <li key={r.id}>
              <div>
                <strong>{r.user}</strong> {verb[r.action]}
                <span className="muted small"> {new Date(r.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
              </div>
              {r.changes.length > 0 && (
                <ul className="changes">
                  {r.changes.map((c) => (
                    <li key={c.field}>
                      {c.field}: from <s className="muted">{c.old || "(empty)"}</s> to {c.new || "(empty)"}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
