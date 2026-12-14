import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, tokenStore } from "./api";
import type { Me } from "./types";

export interface AuthResult {
  token: string;
  user: Me;
}

interface AuthState {
  user: Me | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Resolves to a message (and doesn't log in) when the person must confirm their email first. */
  register: (name: string, email: string, password: string, invite?: string | null) => Promise<string | null>;
  /** Use the {token, user} answer of reset / magic-login / change-password. */
  acceptAuth: (r: AuthResult) => void;
  setUser: (u: Me) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tokenStore.get()) {
      setLoading(false);
      return;
    }
    api<Me>("/auth/me/")
      .then(setUser)
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
  }, []);

  const acceptAuth = useCallback((r: AuthResult) => {
    tokenStore.set(r.token);
    setUser(r.user);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => acceptAuth(await api<AuthResult>("/auth/login/", { method: "POST", body: { email, password } })),
    [acceptAuth],
  );

  const register = useCallback(
    async (name: string, email: string, password: string, invite?: string | null) => {
      const r = await api<AuthResult | { detail: string; verify_email: true }>("/auth/register/", {
        method: "POST",
        body: { name, email, password, invite: invite ?? undefined },
      });
      if ("verify_email" in r) return r.detail;
      acceptAuth(r);
      return null;
    },
    [acceptAuth],
  );

  const logout = useCallback(() => {
    // End this browser's login on the server too; your phone stays logged in.
    api("/auth/logout/", { method: "POST" }).catch(() => undefined).finally(() => {
      tokenStore.clear();
      setUser(null);
    });
  }, []);

  return <AuthContext.Provider value={{ user, loading, login, register, acceptAuth, setUser, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
