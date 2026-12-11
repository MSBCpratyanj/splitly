import { Download, Settings, Share2 } from "lucide-react";
import { GroupIcon } from "../icons";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api, downloadFile } from "../api";
import { useAuth } from "../auth";
import ActivityFeed from "../components/ActivityFeed";
import Avatar from "../components/Avatar";
import Bills from "../components/Bills";
import ExpenseForm from "../components/ExpenseForm";
import UpiPay from "../components/UpiPay";
import RemindButton from "../components/RemindButton";
import SpendingView from "../components/SpendingView";
import Whiteboard from "../components/Whiteboard";
import GroupSettings from "../components/GroupSettings";
import { ExpenseDetail, ExpenseList, SettleUpForm, type SettleSuggestion } from "../components/Expenses";
import { ConvertedLine, useAppData } from "../components/Layout";
import Modal from "../components/Modal";
import { AddMemberForm } from "../components/PeopleForms";
import { formatMoney } from "../money";
import type { Expense, GroupDetail } from "../types";

export default function GroupPage() {
  const { id } = useParams();
  const { user: me } = useAuth();
  const { refresh, version, toast } = useAppData();
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [showDeleted, setShowDeleted] = useState(false);
  const [tab, setTab] = useState<"expenses" | "activity" | "notes" | "spending" | "bills">("expenses");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState(""); // search, applied after typing pauses
  const [error, setError] = useState("");
  const [modal, setModal] = useState<null | "add" | "member" | "settings" | { settle?: SettleSuggestion } | { open: Expense }>(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ group: String(id) });
      if (showDeleted) q.set("include_deleted", "1");
      if (query) q.set("q", query);
      const [g, e] = await Promise.all([api<GroupDetail>(`/groups/${id}/`), api<Expense[]>(`/expenses/?${q}`)]);
      setGroup(g);
      setExpenses(e);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this group.");
    }
  }, [id, showDeleted, query]);

  useEffect(() => {
    load();
  }, [load, version]);

  /** Plain-text balances for WhatsApp etc.: uses the share sheet on phones, the clipboard elsewhere. */
  const shareSummary = async () => {
    if (!group) return;
    const lines = group.debts.length
      ? group.debts.map((d) => `- ${d.from_name} pays ${d.to_name} ${formatMoney(d.amount, d.currency)}`)
      : ["Everyone is settled up."];
    const text = `${group.name}: who owes whom (from Splitly)\n${lines.join("\n")}`;
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: group.name, text });
      } else {
        await navigator.clipboard.writeText(text);
        toast("Summary copied. Paste it in your group chat.");
      }
    } catch {
      /* share sheet closed */
    }
  };

  const exportCsv = async () => {
    if (!group) return;
    try {
      await downloadFile(`/groups/${group.id}/export/`, `${group.name.replace(/[^\w-]+/g, "-")}-expenses.csv`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Export failed.");
    }
  };

  const changed = async () => {
    setModal(null);
    await refresh(); // reloads sidebar + bumps version, which reloads this page
  };

  const toggleSimplify = async () => {
    if (!group) return;
    await api(`/groups/${group.id}/`, { method: "PATCH", body: { simplify_debts: !group.simplify_debts } });
    await load();
  };

  if (error) return <div className="page"><p className="error">{error}</p></div>;
  if (!group) return <div className="page muted">Loading…</div>;

  const mine = Object.entries(group.my_balance);

  return (
    <div className="page with-side">
      <div className="main-col">
        <div className="page-head">
          <div>
            <h1>
              <GroupIcon type={group.group_type} size={26} className="title-icon" /> {group.name}
            </h1>
            <span className="sub">
              {group.members.length} {group.members.length === 1 ? "person" : "people"}, and{" "}
              {mine.length === 0 ? (
                "you're settled up"
              ) : (
                mine.map(([c, a], i) => (
                  <span key={c} className={Number(a) > 0 ? "pos" : "neg"}>
                    {i > 0 && ", "}
                    {Number(a) > 0 ? "you get back" : "you owe"} {formatMoney(Math.abs(Number(a)), c)}
                  </span>
                ))
              )}
            </span>
            <ConvertedLine converted={group.my_balance_converted} />
          </div>
          <div className="head-actions">
            <button className="btn primary" onClick={() => setModal("add")}>
              Add expense
            </button>
            <button className="btn accent" onClick={() => setModal({})}>
              Settle up
            </button>
          </div>
        </div>
        <div className="toolbar">
          <div className="tabs">
            <button className={`tab ${tab === "expenses" ? "active" : ""}`} onClick={() => setTab("expenses")}>Expenses</button>
            <button className={`tab ${tab === "activity" ? "active" : ""}`} onClick={() => setTab("activity")}>Activity</button>
            <button className={`tab ${tab === "bills" ? "active" : ""}`} onClick={() => setTab("bills")}>Bills</button>
            <button className={`tab ${tab === "notes" ? "active" : ""}`} onClick={() => setTab("notes")}>Notes</button>
            <button className={`tab ${tab === "spending" ? "active" : ""}`} onClick={() => setTab("spending")}>Spending</button>
          </div>
          {tab === "expenses" && (
            <input className="search" type="search" placeholder="Search expenses" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search expenses" />
          )}
          <button className="btn small ghost" onClick={shareSummary} aria-label="Copy a summary to share" title="Copy a summary to share">
            <Share2 size={16} aria-hidden="true" /> <span className="btn-label">Share summary</span>
          </button>
          <button className="btn small ghost" onClick={exportCsv} title="Export all expenses as CSV" aria-label="Export all expenses as CSV">
            <Download size={16} aria-hidden="true" /> <span className="btn-label">Export CSV</span>
          </button>
          <button className="btn small ghost" onClick={() => setModal("settings")} aria-label="Group settings" title="Group settings">
            <Settings size={16} aria-hidden="true" /> <span className="btn-label">Settings</span>
          </button>
        </div>
        {tab === "expenses" ? (
          <>
            {query && expenses.length === 0 ? (
              <p className="empty">No expenses match "{query}".</p>
            ) : (
              <ExpenseList expenses={expenses} onOpen={(e) => setModal({ open: e })} showGroup={false} />
            )}
            <label className="check small muted show-deleted">
              <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} /> Show deleted expenses
            </label>
          </>
        ) : tab === "activity" ? (
          <ActivityFeed groupId={group.id} version={version} />
        ) : tab === "bills" ? (
          <Bills groupId={group.id} version={version} />
        ) : tab === "notes" ? (
          <Whiteboard groupId={group.id} />
        ) : (
          <SpendingView groupId={group.id} version={version} />
        )}
      </div>

      <aside className="side-col">
        <h3>Group balances</h3>
        {group.members.map((m) => {
          const rows = group.balances.filter((b) => b.user === m.id);
          return (
            <div key={m.id} className="balance-row">
              <span className="person">
                <Avatar id={m.id} name={m.name} url={m.avatar_url} />
                <span className="name">{m.id === me!.id ? "You" : m.name}</span>
                {!m.registered && <span className="tag" title="Hasn't created an account yet">invited</span>}
              </span>
              {rows.length === 0 ? (
                <span className="muted small">settled up</span>
              ) : (
                <span className="amts">
                  {rows.map((b) => (
                    <span key={b.currency} className={`amt ${Number(b.amount) > 0 ? "pos" : "neg"}`}>
                      <span className="amt-label">{Number(b.amount) > 0 ? "gets back " : "owes "}</span>
                      {formatMoney(Math.abs(Number(b.amount)), b.currency)}
                    </span>
                  ))}
                </span>
              )}
            </div>
          );
        })}

        <h3>Suggested payments</h3>
        {group.debts.length === 0 && <p className="muted small">Nobody owes anything.</p>}
        {group.debts.map((d, i) => (
          <div key={i} className="debt-row">
            <span className="who">
              {d.from_user === me!.id ? "You pay " : `${d.from_name} pays `}
              {d.to_user === me!.id ? "you" : d.to_name}
              <span className="amt">{formatMoney(d.amount, d.currency)}</span>
            </span>
            {d.to_user === me!.id && <RemindButton userId={d.from_user} name={d.from_name} small />}
            {d.from_user === me!.id && (
              <UpiPay
                upiId={group.members.find((m) => m.id === d.to_user)?.upi_id}
                name={d.to_name}
                amount={d.amount}
                currency={d.currency}
                note={`Splitly: ${group.name}`}
                onRecord={() => setModal({ settle: d })}
                small
              />
            )}
            {(d.from_user === me!.id || d.to_user === me!.id) && (
              <button className="btn small" onClick={() => setModal({ settle: d })}>
                Record payment
              </button>
            )}
          </div>
        ))}
        <label className="check small">
          <input type="checkbox" checked={group.simplify_debts} onChange={toggleSimplify} />
          Simplify debts
        </label>
        {group.simplify_debts && group.saved_payments > 0 && (
          <p className="muted small">Saves {group.saved_payments} payment{group.saved_payments > 1 ? "s" : ""} compared with paying everyone back one by one.</p>
        )}

        <button className="btn ghost small" onClick={() => setModal("member")}>
          + Add person to group
        </button>
      </aside>

      {modal === "add" && (
        <Modal title="Add an expense" onClose={() => setModal(null)} wide>
          <ExpenseForm people={group.members} groupId={group.id} group={group} onDone={changed} />
        </Modal>
      )}
      {modal === "settings" && (
        <Modal title="Group settings" onClose={() => setModal(null)}>
          <GroupSettings group={group} onChanged={changed} onRefresh={load} />
        </Modal>
      )}
      {modal === "member" && (
        <Modal title="Add a person" onClose={() => setModal(null)}>
          <AddMemberForm groupId={group.id} onDone={changed} />
        </Modal>
      )}
      {modal && typeof modal === "object" && !("open" in modal) && (
        <Modal title="Settle up" onClose={() => setModal(null)}>
          <SettleUpForm people={group.members} groupId={group.id} suggestion={modal.settle} onDone={changed} />
        </Modal>
      )}
      {modal && typeof modal === "object" && "open" in modal && (
        <ExpenseDetail expense={modal.open} people={group.members} onChanged={changed} onClose={() => setModal(null)} />
      )}
    </div>
  );
}
