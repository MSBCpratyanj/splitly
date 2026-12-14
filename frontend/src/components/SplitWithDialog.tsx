import { useState } from "react";
import { useAuth } from "../auth";
import { GroupIcon } from "../icons";
import type { Expense, Group, User } from "../types";
import Avatar from "./Avatar";
import ExpenseForm from "./ExpenseForm";
import { useAppData } from "./Layout";
import Modal from "./Modal";

/**
 * Turn something you paid into a shared expense: pick a group or a friend, then the usual
 * expense form opens pre-filled from `template`. Calls onDone with the new shared expense.
 */
export default function SplitWithDialog({ title, template, onDone, onClose }: {
  title: string;
  template: Expense;
  onDone: (shared: Expense) => void;
  onClose: () => void;
}) {
  const { user: me } = useAuth();
  const { groups, friends } = useAppData();
  const [target, setTarget] = useState<{ group?: Group; friend?: User } | null>(null);

  if (!target) {
    return (
      <Modal title={title} onClose={onClose}>
        <p className="muted small">Who did you share it with?</p>
        {groups.length > 0 && <h3>Groups</h3>}
        <div className="sheet pick-list">
          {groups.map((g) => (
            <button key={g.id} className="person-row pick" onClick={() => setTarget({ group: g })}>
              <span className="person">
                <span className="avatar" aria-hidden="true"><GroupIcon type={g.group_type} size={16} /></span>
                <span className="name">{g.name}</span>
              </span>
              <span className="muted small">{g.members.length} people</span>
            </button>
          ))}
        </div>
        {friends.length > 0 && <h3>Friends</h3>}
        <div className="sheet pick-list">
          {friends.map((f) => (
            <button key={f.id} className="person-row pick" onClick={() => setTarget({ friend: f })}>
              <span className="person">
                <Avatar id={f.id} name={f.name} url={f.avatar_url} />
                <span className="name">{f.name}</span>
              </span>
            </button>
          ))}
        </div>
        {groups.length === 0 && friends.length === 0 && <p className="empty">Add a group or a friend first.</p>}
      </Modal>
    );
  }

  const people = target.group ? target.group.members : [me!, target.friend!];
  return (
    <Modal title={`${title}: ${target.group?.name ?? target.friend!.name}`} onClose={onClose} wide>
      <button className="link small" onClick={() => setTarget(null)}>Choose someone else</button>
      <ExpenseForm
        people={people}
        groupId={target.group?.id ?? null}
        group={target.group}
        copyOf={{ ...template, group: target.group?.id ?? null, shares: [], is_personal: false }}
        personal={false}
        keepDate
        onDone={onDone}
      />
    </Modal>
  );
}
