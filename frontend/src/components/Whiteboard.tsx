import { useEffect, useState } from "react";
import { api, ApiError } from "../api";

interface Board {
  text: string;
  version: number;
  updated_at: string | null;
  updated_by: string | null;
}

/** Shared notes for a group: wifi passwords, house rules, trip plans. */
export default function Whiteboard({ groupId }: { groupId: number }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<{ kind: "ok" | "error" | "conflict"; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Board>(`/groups/${groupId}/whiteboard/`).then((b) => {
      setBoard(b);
      setText(b.text);
    });
  }, [groupId]);

  if (!board) return <p className="muted">Loading notes…</p>;
  const dirty = text !== board.text;

  const save = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const b = await api<Board>(`/groups/${groupId}/whiteboard/`, { method: "PUT", body: { text, version: board.version } });
      setBoard(b);
      setStatus({ kind: "ok", msg: "Saved." });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Someone else saved first: show their version, keep this person's text so nothing is lost.
        const latest = await api<Board>(`/groups/${groupId}/whiteboard/`);
        setBoard(latest);
        setStatus({ kind: "conflict", msg: `${latest.updated_by ?? "Someone"} changed the notes while you were editing. Their version is below yours; copy what you need, then save again.` });
      } else {
        setStatus({ kind: "error", msg: e instanceof Error ? e.message : "Could not save." });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="whiteboard">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={12}
        maxLength={10000}
        placeholder="Wifi password, house rules, who's bringing what… Everyone in the group can see and edit this."
        aria-label="Group notes"
      />
      <div className="row whiteboard-bar">
        <span className="muted small grow">
          {board.updated_by
            ? `Last edited by ${board.updated_by}, ${new Date(board.updated_at!).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`
            : "No notes yet."}
        </span>
        {dirty && <button className="btn small ghost" onClick={() => setText(board.text)} disabled={busy}>Discard changes</button>}
        <button className="btn primary small" onClick={save} disabled={busy || !dirty}>{busy ? "Saving…" : "Save notes"}</button>
      </div>
      {status && <p className={status.kind === "ok" ? "notice small" : "error small"}>{status.msg}</p>}
      {status?.kind === "conflict" && <pre className="notes conflict">{board.text || "(empty)"}</pre>}
    </div>
  );
}
