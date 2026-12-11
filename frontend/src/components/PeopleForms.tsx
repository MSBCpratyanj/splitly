import { useState, type FormEvent } from "react";
import { api } from "../api";
import type { Group, User } from "../types";

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export function AddGroupForm({ onDone }: { onDone: (g: Group) => void }) {
  const [name, setName] = useState("");
  const [type, setType] = useState("trip");
  const [people, setPeople] = useState([{ name: "", email: "" }]);
  const { busy, error, run } = useSubmit();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const new_members = people.filter((p) => p.email.trim()).map((p) => ({ email: p.email.trim(), name: p.name.trim() }));
      onDone(await api<Group>("/groups/", { method: "POST", body: { name, group_type: type, new_members } }));
    });
  };

  return (
    <form onSubmit={submit} className="form">
      <label>
        Group name
        <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="Goa trip" />
      </label>
      <label>
        Type
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="trip">Trip</option>
          <option value="home">Home</option>
          <option value="couple">Couple</option>
          <option value="other">Other</option>
        </select>
      </label>
      <div className="field-label">Members</div>
      {people.map((p, i) => (
        <div className="row" key={i}>
          <input placeholder="Name" value={p.name} onChange={(e) => setPeople(people.map((q, j) => (j === i ? { ...q, name: e.target.value } : q)))} />
          <input type="email" placeholder="Email" value={p.email} onChange={(e) => setPeople(people.map((q, j) => (j === i ? { ...q, email: e.target.value } : q)))} />
        </div>
      ))}
      <button type="button" className="link" onClick={() => setPeople([...people, { name: "", email: "" }])}>
        + Add another person
      </button>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>
        {busy ? "Saving…" : "Create group"}
      </button>
    </form>
  );
}

export function AddFriendForm({ onDone }: { onDone: (u: User) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const { busy, error, run } = useSubmit();
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => onDone(await api<User>("/friends/", { method: "POST", body: { name, email } })));
      }}
    >
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label>
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <p className="muted small">If they don't have an account yet, they can sign up later with this email and see everything.</p>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>
        {busy ? "Adding…" : "Add friend"}
      </button>
    </form>
  );
}

export function AddMemberForm({ groupId, onDone }: { groupId: number; onDone: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const { busy, error, run } = useSubmit();
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await api(`/groups/${groupId}/members/`, { method: "POST", body: { name, email } });
          onDone();
        });
      }}
    >
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label>
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>
        {busy ? "Adding…" : "Add to group"}
      </button>
    </form>
  );
}

export { useSubmit };
