import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import { ExpenseDetail, ExpenseList } from "../components/Expenses";
import { useAppData } from "../components/Layout";
import type { Expense } from "../types";

/** Search every expense you can see, in all groups and with friends. */
export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const { refresh, version } = useAppData();
  const [text, setText] = useState(q);
  const [results, setResults] = useState<Expense[] | null>(null);
  const [open, setOpen] = useState<Expense | null>(null);

  useEffect(() => setText(q), [q]);

  useEffect(() => {
    if (!q.trim()) {
      setResults(null);
      return;
    }
    api<Expense[]>(`/expenses/?q=${encodeURIComponent(q.trim())}`).then(setResults).catch(() => setResults([]));
  }, [q, version]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Search</h1>
      </div>
      <form
        className="row search-row"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setParams(text.trim() ? { q: text.trim() } : {});
        }}
      >
        <input className="grow" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Description or notes, in every group" aria-label="Search all expenses" autoFocus />
        <button className="btn primary">Search</button>
      </form>
      {results === null ? (
        <p className="muted">Search finds expenses in all your groups and with friends.</p>
      ) : results.length === 0 ? (
        <p className="empty">Nothing matches “{q}”. Try a shorter word.</p>
      ) : (
        <>
          <p className="muted small">{results.length} {results.length === 1 ? "expense" : "expenses"} match “{q}”.</p>
          <ExpenseList expenses={results} onOpen={setOpen} />
        </>
      )}
      {open && (
        <ExpenseDetail
          expense={open}
          people={open.shares.map((s) => s.user)}
          onChanged={async () => {
            setOpen(null);
            await refresh();
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
