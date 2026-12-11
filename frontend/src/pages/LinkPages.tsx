import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
import { useAuth, type AuthResult } from "../auth";
import AuthShell from "../components/AuthShell";

function useLinkParams() {
  const q = new URLSearchParams(useLocation().search);
  return { uid: q.get("uid") ?? "", token: q.get("token") ?? "" };
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <AuthShell>
      <h2>{title}</h2>
      {children}
    </AuthShell>
  );
}

/** Opened from the password-reset email. */
export function ResetPasswordPage() {
  const { acceptAuth } = useAuth();
  const { uid, token } = useLinkParams();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      acceptAuth(await api<AuthResult>("/auth/password-reset/confirm/", { method: "POST", body: { uid, token, password } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Choose a new password">
      <form className="form" onSubmit={submit}>
        <label>
          New password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoFocus />
        </label>
        <label>
          Repeat it
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save and log in"}</button>
        <Link to="/forgot" className="link small">Need a new link?</Link>
      </form>
    </Card>
  );
}

/** Opened from the one-time login email: logs in straight away. */
export function MagicLoginPage() {
  const { acceptAuth } = useAuth();
  const { uid, token } = useLinkParams();
  const [error, setError] = useState("");
  const tried = useRef(false); // StrictMode runs effects twice; the link only works once

  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    api<AuthResult>("/auth/magic-login/", { method: "POST", body: { uid, token } })
      .then(acceptAuth)
      .catch((err) => setError(err instanceof Error ? err.message : "Something went wrong."));
  }, [uid, token, acceptAuth]);

  return (
    <Card title="Logging you in…">
      {error ? (
        <>
          <p className="error">{error}</p>
          <Link to="/forgot" className="btn">Send a new link</Link>
        </>
      ) : (
        <p className="muted">One moment.</p>
      )}
    </Card>
  );
}
