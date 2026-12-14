import { ArrowLeft, FileUp, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, apiUpload } from "../api";
import { useAuth } from "../auth";
import { CATEGORY_TREE, categoryLabel, isOwnCategory } from "../categories";
import { useOwnCategories } from "../ownCategories";
import { useAppData } from "../components/Layout";
import SplitWithDialog from "../components/SplitWithDialog";
import { formatMoney } from "../money";
import { CURRENCIES, INCOME_CATEGORIES, templateExpense, type ImportedRow, type StatementImport } from "../types";

type Choice = { action: "personal" | "income" | "skip"; category: string; description: string };

const day = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Upload a bank/card CSV, review every row, then add it to Money. Nothing is saved until "Add". */
export default function ImportPage() {
  const { id } = useParams();
  return id ? <Review id={Number(id)} /> : <Upload />;
}

function Upload() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [currency, setCurrency] = useState(user?.default_currency ?? "INR");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [past, setPast] = useState<StatementImport[]>([]);

  useEffect(() => {
    api<StatementImport[]>("/imports/").then(setPast).catch(() => undefined);
  }, []);

  const upload = async (f: File) => {
    setBusy(true);
    setError("");
    try {
      const data = await apiUpload<StatementImport>("/imports/", f, { currency });
      navigate(`/money/import/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page narrow">
      <Link to="/money" className="link small back"><ArrowLeft size={14} aria-hidden="true" /> Money</Link>
      <div className="page-head">
        <div>
          <h1>Import a statement</h1>
          <span className="sub">Add your bank or card spending without typing it in. You'll check every line before anything is saved.</span>
        </div>
      </div>
      <ol className="steps">
        <li>In your bank's app or website, download your statement as <strong>CSV</strong> (sometimes called Excel/CSV or "delimited").</li>
        <li>Upload it here. Splitly finds the columns, cleans up names like “UPI/…/ZOMATO/…”, and guesses categories.</li>
        <li>Review: keep as personal, split with friends, or skip. Then add.</li>
      </ol>
      <div className="row upload-row">
        <label>
          Statement currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <input ref={input} type="file" accept=".csv,text/csv,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        <button className="btn primary" disabled={busy} onClick={() => input.current?.click()}>
          <FileUp size={16} aria-hidden="true" /> {busy ? "Reading…" : "Choose CSV file"}
        </button>
      </div>
      <p className="muted small">CSV up to 2 MB. PDF statements aren't supported yet. The file is read on our server and only the transactions are kept; nothing is shared with anyone.</p>
      {error && <p className="error">{error}</p>}

      {past.length > 0 && (
        <>
          <h3>Earlier imports</h3>
          <div className="sheet">
            {past.map((p) => (
              <Link key={p.id} to={`/money/import/${p.id}`} className="person-row">
                <span>
                  <strong className="block">{p.filename}</strong>
                  <span className="muted small">{new Date(p.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</span>
                </span>
                <span className={p.counts.pending ? "warn small" : "muted small"}>
                  {p.counts.pending ? `${p.counts.pending} to review` : "Done"}
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Review({ id }: { id: number }) {
  const navigate = useNavigate();
  const { refresh, toast } = useAppData();
  const [st, setSt] = useState<StatementImport | null>(null);
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [splitting, setSplitting] = useState<ImportedRow | null>(null);
  const own = useOwnCategories();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const s = await api<StatementImport>(`/imports/${id}/`);
    setSt(s);
    setChoices((prev) => {
      const next = { ...prev };
      for (const r of s.rows ?? []) {
        if (r.status !== "pending" || next[r.id]) continue;
        // Likely duplicates start as "skip"; everything else as the obvious choice.
        next[r.id] = {
          action: r.duplicate_of ? "skip" : r.direction === "debit" ? "personal" : "income",
          category: r.suggested_category,
          description: r.merchant,
        };
      }
      return next;
    });
  }, [id]);
  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Could not load this statement."));
  }, [load]);

  const pending = useMemo(() => (st?.rows ?? []).filter((r) => r.status === "pending"), [st]);
  const done = useMemo(() => (st?.rows ?? []).filter((r) => r.status !== "pending"), [st]);
  const toAdd = pending.filter((r) => choices[r.id]?.action !== "skip").length;

  const set = (rowId: number, patch: Partial<Choice>) => setChoices({ ...choices, [rowId]: { ...choices[rowId], ...patch } });

  const apply = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await api<StatementImport & { added: Record<string, number> }>(`/imports/${id}/apply/`, {
        method: "POST",
        body: { rows: pending.map((row) => ({ id: row.id, ...choices[row.id] })) },
      });
      const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
      toast(`Added ${n(r.added.personal, "expense", "expenses")} and ${n(r.added.income, "income entry", "income entries")}`);
      await refresh();
      navigate("/money");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add.");
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    if (!confirm("Discard this statement? Lines you already added stay in Money.")) return;
    await api(`/imports/${id}/`, { method: "DELETE" });
    navigate("/money/import");
  };

  if (error && !st) return <div className="page"><p className="error">{error}</p></div>;
  if (!st) return <div className="page muted">Loading…</div>;

  return (
    <div className="page">
      <Link to="/money/import" className="link small back"><ArrowLeft size={14} aria-hidden="true" /> Imports</Link>
      <div className="page-head">
        <div>
          <h1>Review {st.filename}</h1>
          <span className="sub">
            {pending.length} to review, {done.length} done{st.skipped_lines ? `. ${st.skipped_lines} lines without a transaction were ignored.` : "."}
          </span>
        </div>
        <div className="head-actions">
          <button className="btn ghost danger" onClick={discard}>Discard</button>
          <button className="btn primary" onClick={apply} disabled={busy || pending.length === 0}>
            {busy ? "Adding…" : toAdd ? `Add ${toAdd} ${toAdd === 1 ? "item" : "items"}` : "Mark all skipped"}
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}

      {pending.length > 0 && (
        <div className="sheet review">
          {pending.map((r) => {
            const c = choices[r.id];
            if (!c) return null;
            const debit = r.direction === "debit";
            return (
              <div key={r.id} className={`review-row ${c.action === "skip" ? "skipped" : ""}`}>
                <div className="review-main">
                  <span className="review-date">{day(r.date)}</span>
                  <div className="review-desc">
                    <input value={c.description} onChange={(e) => set(r.id, { description: e.target.value })} aria-label="Name" disabled={c.action === "skip"} />
                    <span className="muted small" title={r.description}>{r.description}</span>
                    {r.duplicate_of && (
                      <span className="dup small"><TriangleAlert size={13} aria-hidden="true" /> Possible duplicate: {r.duplicate_of}</span>
                    )}
                  </div>
                  <span className={`review-amt ${debit ? "neg" : "pos"}`}>{debit ? "−" : "+"}{formatMoney(r.amount, st.currency)}</span>
                </div>
                <div className="review-controls">
                  <div className="tabs" role="radiogroup" aria-label="What to do">
                    {(debit ? ["personal", "split", "skip"] : ["income", "skip"]).map((a) => (
                      <button key={a} role="radio" aria-checked={c.action === a} className={`tab ${c.action === a ? "active" : ""}`}
                              onClick={() => (a === "split" ? setSplitting(r) : set(r.id, { action: a as Choice["action"] }))}>
                        {a === "personal" ? "Personal" : a === "split" ? "Split with…" : a === "income" ? "Income" : "Skip"}
                      </button>
                    ))}
                  </div>
                  {c.action !== "skip" && (
                    <select value={c.category} onChange={(e) => set(r.id, { category: e.target.value })} aria-label="Category">
                      {debit && own.length > 0 && (
                        <optgroup label="Your categories">{own.map((oc) => <option key={oc.key} value={oc.key}>{oc.name}</option>)}</optgroup>
                      )}
                      {debit
                        ? Object.entries(CATEGORY_TREE).map(([k, cat]) =>
                            Object.keys(cat.children).length ? (
                              <optgroup key={k} label={cat.label}>
                                <option value={k}>{cat.label} (general)</option>
                                {Object.entries(cat.children).map(([ck, cl]) => <option key={ck} value={`${k}/${ck}`}>{cl}</option>)}
                              </optgroup>
                            ) : <option key={k} value={k}>{cat.label}</option>,
                          )
                        : Object.entries(INCOME_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {pending.length === 0 && <p className="empty">Everything in this statement is done. <Link className="link" to="/money">Back to Money</Link></p>}

      {done.length > 0 && (
        <>
          <h3>Done</h3>
          <div className="sheet">
            {done.map((r) => (
              <div key={r.id} className="person-row">
                <span>
                  <strong className="block">{r.merchant}</strong>
                  <span className="muted small">{day(r.date)}, {r.status === "personal" ? `personal, ${categoryLabel(r.suggested_category)}` : r.status === "shared" ? "split with others" : r.status === "income" ? "income" : "skipped"}</span>
                </span>
                <span className="money-amt">{formatMoney(r.amount, st.currency)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {splitting && (
        <SplitWithDialog
          title="Split this spend"
          template={templateExpense({
            description: choices[splitting.id]?.description || splitting.merchant,
            cost: splitting.amount, currency: st.currency, date: splitting.date,
            category: isOwnCategory(choices[splitting.id]?.category ?? "") ? "general" : choices[splitting.id]?.category || splitting.suggested_category,
            notes: `From ${st.filename}: ${splitting.description}`.slice(0, 300),
          })}
          onClose={() => setSplitting(null)}
          onDone={async (shared) => {
            await api(`/imports/rows/${splitting.id}/link/`, { method: "POST", body: { expense: shared.id } });
            setSplitting(null);
            toast(`Split "${shared.description}"`);
            await load();
            await refresh();
          }}
        />
      )}
    </div>
  );
}
