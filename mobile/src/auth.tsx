import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler, tokenStore } from "./api";
import type { AuthResult, Me } from "./types";

interface AuthState {
  user: Me | null;
  /** True until we know whether a saved token is still good. */
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Resolves to a message (and doesn't log in) when the person must confirm their email first. */
  register: (name: string, email: string, password: string, invite?: string | null) => Promise<string | null>;
  /** Use the {token, user} answer of reset / magic-login / change-password. */
  acceptAuth: (r: AuthResult) => Promise<void>;
  logout: () => Promise<void>;
  /** Replace the signed-in user's details after a profile change. */
  setUser: (u: Me) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    (async () => {
      try {
        if (await tokenStore.get()) setUser(await api<Me>("/auth/me/"));
      } catch {
        // Offline or expired: show Login. (A 401 already cleared the token.)
      } finally {
        setLoading(false);
      }
    })();
    return () => setUnauthorizedHandler(null);
  }, []);

  const acceptAuth = useCallback(async (r: AuthResult) => {
    await tokenStore.set(r.token);
    setUser(r.user);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => acceptAuth(await api<AuthResult>("/auth/login/", { method: "POST", auth: false, body: { email, password } })),
    [acceptAuth],
  );

  const register = useCallback(
    async (name: string, email: string, password: string, invite?: string | null) => {
      const r = await api<AuthResult | { detail: string; verify_email: true }>("/auth/register/", {
        method: "POST",
        auth: false,
        body: { name, email, password, invite: invite ?? undefined },
      });
      if ("verify_email" in r) return r.detail;
      await acceptAuth(r);
      return null;
    },
    [acceptAuth],
  );

  const logout = useCallback(async () => {
    // End this device's login on the server too (best effort: offline still logs out here).
    await api("/auth/logout/", { method: "POST" }).catch(() => undefined);
    await tokenStore.clear();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, loading, login, register, acceptAuth, logout, setUser }), [user, loading, login, register, acceptAuth, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
