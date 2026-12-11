import { getThemePref, setThemePref, type ThemePref } from "../theme";
import PhotoPicker from "../components/PhotoPicker";
import { useState, type FormEvent } from "react";
import { api } from "../api";
import { useAuth, type AuthResult } from "../auth";
import { useAppData } from "../components/Layout";
import { CURRENCIES, type Me } from "../types";

export default function ProfilePage() {
  const { user, setUser, acceptAuth } = useAuth();
  const { refresh } = useAppData();
  const [name, setName] = useState(user!.name);
  const [currency, setCurrency] = useState(user!.default_currency);
  const [upi, setUpi] = useState(user!.upi_id ?? "");
  const [saved, setSaved] = useState("");
  const [err, setErr] = useState("");

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<ThemePref>(getThemePref());

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSaved("");
    setErr("");
    try {
      setUser(await api<Me>("/auth/me/", { method: "PATCH", body: { name, default_currency: currency, upi_id: upi.trim() } }));
      setSaved("Saved.");
      await refresh(); // balances are re-converted to the new currency
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setPwMsg("");
    setPwErr("");
    try {
      acceptAuth(await api<AuthResult>("/auth/change-password/", { method: "POST", body: { current_password: current, new_password: next } }));
      setCurrent("");
      setNext("");
      setPwMsg("Password changed. Other devices have been logged out.");
    } catch (e2) {
      setPwErr(e2 instanceof Error ? e2.message : "Could not change password.");
    } finally {
      setBusy(false);
    }
  };

  // Keep the user's current currency selectable even if it isn't in the short list.
  const currencies = CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES];

  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>Your account</h1>
      </div>
      <PhotoPicker />
      <form className="form" onSubmit={saveProfile}>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          Email
          <input value={user!.email} readOnly disabled />
        </label>
        <label>
          Default currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <span className="muted small">Used for new expenses, and to show an estimated total when you have balances in several currencies.</span>
        </label>
        <label>
          Your UPI ID (optional)
          <input value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="name@okbank" autoComplete="off" spellCheck={false} />
          <span className="muted small">Lets friends who owe you pay with Google Pay, PhonePe or any UPI app. Only your friends and group members see it.</span>
        </label>
        {err && <p className="error">{err}</p>}
        {saved && <p className="notice">{saved}</p>}
        <button className="btn primary" disabled={busy}>Save</button>
      </form>

      <h3>Notifications</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={user!.email_notifications}
          onChange={async (e) => setUser(await api<Me>("/auth/me/notifications/", { method: "PATCH", body: { email_notifications: e.target.checked } }))}
        />
        Email me when someone adds, edits or comments on an expense I'm part of
      </label>
      <p className="muted small">Reminders from friends are always emailed. New activity also shows on the bell at the top.</p>

      <h3>Appearance</h3>
      <div className="tabs" role="radiogroup" aria-label="Theme">
        {(["system", "light", "dark"] as ThemePref[]).map((t) => (
          <button key={t} role="radio" aria-checked={theme === t} className={`tab ${theme === t ? "active" : ""}`} onClick={() => { setThemePref(t); setTheme(t); }}>
            {t === "system" ? "Match my device" : t === "light" ? "Light" : "Dark"}
          </button>
        ))}
      </div>

      <h3>Password</h3>
      {user!.google_linked && <p className="muted small">You can also log in with Google ({user!.email}).</p>}
      {!user!.has_password ? (
        <p className="muted">
          You don't have a password yet. To set one, log out and use “Forgot password?”: we'll email you a link.
        </p>
      ) : (
      <form className="form" onSubmit={changePassword}>
        <label>
          Current password
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
        </label>
        <label>
          New password
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} autoComplete="new-password" />
        </label>
        {pwErr && <p className="error">{pwErr}</p>}
        {pwMsg && <p className="notice">{pwMsg}</p>}
        <button className="btn" disabled={busy}>Change password</button>
      </form>
      )}
    </div>
  );
}
