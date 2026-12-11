import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useAppData } from "../components/Layout";

interface InviteInfo {
  group: { id: number; name: string; member_count: number };
  already_member: boolean;
}

/** Opened from a group invite link: shows the group and asks before joining. */
export default function JoinPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { refresh } = useAppData();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<InviteInfo>(`/invites/${encodeURIComponent(token ?? "")}/`)
      .then(setInfo)
      .catch((e) => setError(e instanceof Error ? e.message : "This invite link doesn't work."));
  }, [token]);

  const join = async () => {
    setBusy(true);
    try {
      const r = await api<{ group: number }>(`/invites/${encodeURIComponent(token ?? "")}/join/`, { method: "POST" });
      await refresh();
      navigate(`/groups/${r.group}`, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join.");
      setBusy(false);
    }
  };

  return (
    <div className="page narrow">
      {error && (
        <>
          <h1>Invite link</h1>
          <p className="error">{error}</p>
          <p className="muted small">Ask a group member to send you the current link.</p>
          <Link to="/" className="btn">Go to dashboard</Link>
        </>
      )}
      {!error && !info && <p className="muted">Checking the link…</p>}
      {info && (
        <div className="join-card">
          <h1>Join “{info.group.name}”?</h1>
          <p className="muted">{info.group.member_count} people are in this group. Once you join, you can add and see its expenses.</p>
          {info.already_member ? (
            <Link to={`/groups/${info.group.id}`} className="btn primary">You're already in it. Open the group</Link>
          ) : (
            <div className="row">
              <button className="btn primary" onClick={join} disabled={busy}>{busy ? "Joining…" : "Join group"}</button>
              <Link to="/" className="btn">Not now</Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
