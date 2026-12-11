import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useAuth, type AuthResult } from "../auth";

/* Minimal typing for Google Identity Services (https://accounts.google.com/gsi/client). */
interface GoogleId {
  initialize(o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: "popup" }): void;
  renderButton(el: HTMLElement, o: Record<string, unknown>): void;
}
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

let scriptPromise: Promise<void> | null = null;
function loadGoogleScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't load Google sign-in."));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/** "Continue with Google". Renders nothing unless the server has GOOGLE_CLIENT_ID set. */
export default function GoogleButton() {
  const { acceptAuth } = useAuth();
  const box = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ google_client_id: string | null }>("/auth/config/").then((c) => setClientId(c.google_client_id)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!clientId || !box.current) return;
    loadGoogleScript()
      .then(() => {
        const gid = window.google!.accounts.id;
        gid.initialize({
          client_id: clientId,
          ux_mode: "popup",
          callback: async ({ credential }) => {
            setError("");
            try {
              acceptAuth(await api<AuthResult>("/auth/google/", { method: "POST", body: { credential } }));
            } catch (e) {
              setError(e instanceof Error ? e.message : "Google sign-in failed.");
            }
          },
        });
        gid.renderButton(box.current!, { theme: "outline", size: "large", text: "continue_with", shape: "pill", width: 320 });
      })
      .catch((e) => setError(e.message));
  }, [clientId, acceptAuth]);

  if (!clientId) return null;
  return (
    <div className="google">
      <div className="or"><span>or</span></div>
      <div ref={box} />
      {error && <p className="error small">{error}</p>}
    </div>
  );
}
