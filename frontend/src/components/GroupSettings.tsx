import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import type { GroupDetail } from "../types";
import { useSubmit } from "./PeopleForms";

/** Rename, change type, remove members, leave or delete a group. */
/** onChanged: something changed and the dialog can close. onRefresh: reload group data but stay open. */
export default function GroupSettings({ group, onChanged, onRefresh }: { group: GroupDetail; onChanged: (gone?: boolean) => void; onRefresh: () => void }) {
  const { user: me } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(group.name);
  const [type, setType] = useState(group.group_type);
  const { busy, error, run } = useSubmit();

  const owes = (uid: number) => group.balances.some((b) => b.user === uid);
  const everyoneSettled = group.balances.length === 0;

  const save = () =>
    run(async () => {
      await api(`/groups/${group.id}/`, { method: "PATCH", body: { name, group_type: type } });
      onChanged();
    });

  const removeMember = (uid: number, who: string) =>
    run(async () => {
      if (!confirm(`Remove ${who} from "${group.name}"?`)) return;
      await api(`/groups/${group.id}/remove-member/`, { method: "POST", body: { user: uid } });
      onChanged();
    });

  const leave = () =>
    run(async () => {
      if (!confirm(`Leave "${group.name}"? You won't see its expenses any more.`)) return;
      await api(`/groups/${group.id}/leave/`, { method: "POST" });
      onChanged(true);
      navigate("/");
    });

  const del = () =>
    run(async () => {
      if (!confirm(`Delete "${group.name}" and all its expenses for everyone? This can't be undone.`)) return;
      await api(`/groups/${group.id}/`, { method: "DELETE" });
      onChanged(true);
      navigate("/");
    });

  return (
    <div className="form">
      <div className="row">
        <label className="grow">
          Group name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Type
          <select value={type} onChange={(e) => setType(e.target.value as GroupDetail["group_type"])}>
            <option value="trip">Trip</option>
            <option value="home">Home</option>
            <option value="couple">Couple</option>
            <option value="other">Other</option>
          </select>
        </label>
      </div>
      <button className="btn primary" disabled={busy || !name.trim() || (name === group.name && type === group.group_type)} onClick={save}>
        Save
      </button>

      <InviteLink group={group} onChanged={onRefresh} />
      <DefaultSplit group={group} onChanged={onRefresh} />

      <h3>Members</h3>
      {group.members.map((m) => (
        <div className="balance-row" key={m.id}>
          <span>
            {m.id === me!.id ? "You" : m.name} <span className="muted small">{m.email}</span>
          </span>
          {m.id !== me!.id &&
            (owes(m.id) ? (
              <span className="muted small" title="Settle up first">not settled</span>
            ) : (
              <button className="btn small danger" disabled={busy} onClick={() => removeMember(m.id, m.name)}>
                Remove
              </button>
            ))}
        </div>
      ))}
      <p className="muted small">People can only be removed, or leave, once they are settled up in this group.</p>

      <h3>Danger zone</h3>
      <div className="row">
        <button className="btn danger" disabled={busy || owes(me!.id) || group.members.length <= 1} onClick={leave}
                title={owes(me!.id) ? "Settle up first" : undefined}>
          Leave group
        </button>
        <button className="btn danger" disabled={busy || !everyoneSettled} onClick={del}
                title={!everyoneSettled ? "Everyone must be settled up first" : undefined}>
          Delete group
        </button>
      </div>
      {!everyoneSettled && <p className="muted small">The group can be deleted once everyone is settled up.</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}


function InviteLink({ group, onChanged }: { group: GroupDetail; onChanged: () => void }) {
  const [token, setToken] = useState(group.invite_token);
  const [copied, setCopied] = useState(false);
  const { busy, error, run } = useSubmit();
  const link = `${window.location.origin}/join/${token}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const reset = () =>
    run(async () => {
      if (!confirm("Make a new link? The old link will stop working.")) return;
      const r = await api<{ invite_token: string }>(`/groups/${group.id}/reset-invite/`, { method: "POST" });
      setToken(r.invite_token);
      onChanged();
    });

  return (
    <>
      <h3>Invite link</h3>
      <p className="muted small">Anyone with this link can join the group after logging in. Share it only with people you trust.</p>
      <div className="row">
        <input className="grow" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Invite link" />
        <button type="button" className="btn small" onClick={copy}>{copied ? <><Check size={15} aria-hidden="true" /> Copied</> : <><Copy size={15} aria-hidden="true" /> Copy</>}</button>
        <button type="button" className="btn small ghost" onClick={reset} disabled={busy}>New link</button>
      </div>
      {error && <p className="error small">{error}</p>}
    </>
  );
}

function DefaultSplit({ group, onChanged }: { group: GroupDetail; onChanged: () => void }) {
  const { user: me } = useAuth();
  const [type, setType] = useState(group.default_split_type);
  const [values, setValues] = useState<Record<number, string>>(() =>
    Object.fromEntries(group.members.map((m) => [m.id, group.default_split[String(m.id)] ?? (group.default_split_type === "shares" ? "1" : "")])),
  );
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useSubmit();

  const sum = Object.values(values).reduce((a, v) => a + Number(v || 0), 0);
  const invalid = type === "percent" ? Math.abs(sum - 100) > 0.001 : type === "shares" ? sum <= 0 : false;

  const save = () =>
    run(async () => {
      await api(`/groups/${group.id}/default-split/`, {
        method: "PUT",
        body: { split_type: type, values: type === "equal" ? [] : group.members.map((m) => ({ user: m.id, value: values[m.id] || "0" })) },
      });
      setSaved(true);
      onChanged();
    });

  return (
    <>
      <h3>Default split</h3>
      <p className="muted small">New expenses in this group start with this split. You can still change it per expense.</p>
      <div className="tabs">
        {(["equal", "percent", "shares"] as const).map((t) => (
          <button type="button" key={t} className={`tab ${type === t ? "active" : ""}`} onClick={() => { setType(t); setSaved(false); }}>
            {t === "equal" ? "Equally" : t === "percent" ? "Percentages" : "Shares"}
          </button>
        ))}
      </div>
      {type !== "equal" && (
        <div className="split-table">
          {group.members.map((m) => (
            <div className="split-row" key={m.id}>
              <span className="grow">{m.id === me!.id ? "You" : m.name}</span>
              <span className="value-input">
                <input type="number" min="0" step={type === "shares" ? "1" : "0.01"} value={values[m.id] ?? ""}
                       onChange={(e) => { setValues({ ...values, [m.id]: e.target.value }); setSaved(false); }}
                       aria-label={`${m.name} ${type}`} />
                <span className="muted small">{type === "percent" ? "%" : "shares"}</span>
              </span>
            </div>
          ))}
          {type === "percent" && invalid && <p className="error small">Percentages add up to {+sum.toFixed(3)}%, not 100%.</p>}
        </div>
      )}
      <div className="row">
        <button type="button" className="btn" onClick={save} disabled={busy || invalid}>Save default split</button>
        {saved && <span className="notice small">Saved.</span>}
      </div>
      {error && <p className="error small">{error}</p>}
    </>
  );
}
