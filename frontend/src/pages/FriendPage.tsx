import { UserMinus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import Avatar from "../components/Avatar";
import RemindButton from "../components/RemindButton";
import UpiPay from "../components/UpiPay";
import ExpenseForm from "../components/ExpenseForm";
import { ExpenseDetail, ExpenseList, SettleUpForm } from "../components/Expenses";
import { BalanceTag, useAppData } from "../components/Layout";
import Modal from "../components/Modal";
import type { Expense, Friend } from "../types";

export default function FriendPage() {
  const { id } = useParams();
  const { user: me } = useAuth();
  const { refresh, version } = useAppData();
  const [friend, setFriend] = useState<Friend | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<null | "add" | "settle" | { open: Expense }>(null);

  const load = useCallback(async () => {
    try {
      const [f, e] = await Promise.all([api<Friend>(`/friends/${id}/`), api<Expense[]>(`/expenses/?friend=${id}`)]);
      setFriend(f);
      setExpenses(e);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this friend.");
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load, version]);

  const people = useMemo(() => (friend && me ? [me, friend] : []), [friend, me]);

  const navigate = useNavigate();
  const [removeError, setRemoveError] = useState("");
  const removeFriend = async () => {
    if (!friend || !confirm(`Remove ${friend.name} from your friends? Your shared history stays in any groups.`)) return;
    setRemoveError("");
    try {
      await api(`/friends/${friend.id}/remove/`, { method: "DELETE" });
      await refresh();
      navigate("/", { replace: true });
    } catch (e) {
      setRemoveError(e instanceof Error ? e.message : "Could not remove.");
    }
  };

  const changed = async () => {
    setModal(null);
    await refresh();
  };

  if (error) return <div className="page"><p className="error">{error}</p></div>;
  if (!friend) return <div className="page muted">Loading…</div>;

  // Settle suggestion: whoever owes pays the other, in the first currency with a balance.
  const first = Object.entries(friend.balance)[0];
  const suggestion = first
    ? Number(first[1]) > 0
      ? { from_user: friend.id, to_user: me!.id, amount: String(Math.abs(Number(first[1]))), currency: first[0] }
      : { from_user: me!.id, to_user: friend.id, amount: String(Math.abs(Number(first[1]))), currency: first[0] }
    : undefined;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="person">
            <Avatar id={friend.id} name={friend.name} url={friend.avatar_url} size="lg" />
            <div>
              <h1>
                {friend.name} {!friend.registered && <span className="tag" title="Hasn't created an account yet">invited</span>}
              </h1>
              <span className="muted small">{friend.email}</span>
            </div>
          </div>
          <div>
            <BalanceTag balance={friend.balance} />
          </div>
        </div>
        <div className="head-actions">
          {Object.values(friend.balance).some((v) => Number(v) > 0) && <RemindButton userId={friend.id} name={friend.name} />}
          {Number(friend.balance.INR ?? 0) < 0 && (
            <UpiPay
              upiId={friend.upi_id}
              name={friend.name}
              amount={String(Math.abs(Number(friend.balance.INR)))}
              currency="INR"
              note="Splitly settle up"
              onRecord={() => setModal("settle")}
            />
          )}
          <button className="btn primary" onClick={() => setModal("add")}>
            Add expense
          </button>
          <button className="btn accent" onClick={() => setModal("settle")}>
            Settle up
          </button>
        </div>
      </div>
      <div className="row friend-bar">
        <p className="muted small grow">Everything you share with {friend.name}, in groups and outside them.</p>
        <button className="btn small ghost danger" onClick={removeFriend}>
          <UserMinus size={15} aria-hidden="true" /> Remove friend
        </button>
      </div>
      {removeError && <p className="error">{removeError}</p>}
      <ExpenseList expenses={expenses} onOpen={(e) => setModal({ open: e })} />

      {modal === "add" && (
        <Modal title={`Add an expense with ${friend.name}`} onClose={() => setModal(null)} wide>
          <ExpenseForm people={people} groupId={null} onDone={changed} />
        </Modal>
      )}
      {modal === "settle" && (
        <Modal title="Settle up" onClose={() => setModal(null)}>
          <SettleUpForm people={people} groupId={null} suggestion={suggestion} onDone={changed} />
        </Modal>
      )}
      {modal && typeof modal === "object" && (
        <ExpenseDetail
          expense={modal.open}
          people={modal.open.group ? modal.open.shares.map((s) => s.user) : people}
          onChanged={changed}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
