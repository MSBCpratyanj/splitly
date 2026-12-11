import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import AuthShell from "../components/AuthShell";
import GoogleButton from "../components/GoogleButton";

type Mode = "login" | "register" | "forgot";

export default function AuthPage({ initialMode }: { initialMode: Mode }) {
  const { login, register } = useAuth();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const invite = params.get("invite");
  const next = params.get("next");
  const mode = initialMode;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [inviteNote, setInviteNote] = useState("");

  // Emailed invite: pre-fill the sign-up form (the email isn't in the URL, only a signed token).
  useEffect(() => {
    if (!invite) return;
    api<{ email: string; name: string; registered: boolean }>(`/auth/invite-info/?token=${encodeURIComponent(invite)}`)
      .then((i) => {
        setEmail(i.email);
        setName(i.name);
        setInviteNote(i.registered ? "You already have an account. Log in instead." : "You were invited. Choose a password to finish your account.");
      })
      .catch((e) => setError(e.message));
  }, [invite]);

  useEffect(() => {
    setError("");
    setNotice("");
  }, [mode]);

  const keep = (path: string) => (next ? `${path}?next=${encodeURIComponent(next)}` : path);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === "login") run(() => login(email, password));
    else if (mode === "register")
      run(async () => {
        const msg = await register(name, email, password, invite);
        if (msg) setNotice(msg); // invited email: they must open the link we just emailed
      });
  };

  const sendLink = (kind: "password-reset" | "magic-link") =>
    run(async () => {
      const r = await api<{ detail: string }>(`/auth/${kind}/`, { method: "POST", body: { email } });
      setNotice(r.detail + " Check your inbox (and spam).");
    });

  return (
    <AuthShell>
        <h2>{mode === "login" ? "Log in" : mode === "register" ? "Create your account" : "Can't log in?"}</h2>
        {inviteNote && <p className="notice">{inviteNote}</p>}

        {mode === "forgot" ? (
          <form className="form" onSubmit={(e) => { e.preventDefault(); sendLink("password-reset"); }}>
            <label>
              Your email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            </label>
            {error && <p className="error">{error}</p>}
            {notice && <p className="notice">{notice}</p>}
            <button className="btn primary" disabled={busy || !email}>Email me a reset link</button>
            <button type="button" className="btn" disabled={busy || !email} onClick={() => sendLink("magic-link")}>
              Email me a one-time login link
            </button>
          </form>
        ) : (
          <form onSubmit={submit} className="form">
            {mode === "register" && (
              <label>
                Your name
                <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
              </label>
            )}
            <label>
              Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus={mode === "login"} readOnly={!!invite && !!email} />
            </label>
            <label>
              Password
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === "register" ? 8 : undefined} />
            </label>
            {error && <p className="error">{error}</p>}
            {notice && <p className="notice" role="status">{notice}</p>}
            <button className="btn primary" disabled={busy}>
              {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
            </button>
            {mode === "login" && (
              <Link to={keep("/forgot")} className="link small">Forgot password?</Link>
            )}
          </form>
        )}

        {mode !== "forgot" && <GoogleButton />}

        <p className="small">
          {mode === "register" ? "Already have an account? " : "New here? "}
          <Link className="link" to={keep(mode === "register" ? "/login" : "/register")}>
            {mode === "register" ? "Log in" : "Create an account"}
          </Link>
          {mode === "forgot" && (
            <>
              {" · "}
              <Link className="link" to={keep("/login")}>Back to log in</Link>
            </>
          )}
        </p>
    </AuthShell>
  );
}
