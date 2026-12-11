import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth";
import Layout from "./components/Layout";
import ActivityPage from "./pages/ActivityPage";
import AuthPage from "./pages/AuthPage";
import Dashboard from "./pages/Dashboard";
import FriendPage from "./pages/FriendPage";
import GroupPage from "./pages/GroupPage";
import JoinPage from "./pages/JoinPage";
import { MagicLoginPage, ResetPasswordPage } from "./pages/LinkPages";
import ImportPage from "./pages/ImportPage";
import MoneyPage from "./pages/MoneyPage";
import ProfilePage from "./pages/ProfilePage";
import SearchPage from "./pages/SearchPage";
import SpendingPage from "./pages/SpendingPage";

/** Only allow same-site paths as a post-login destination. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

function LoggedOut() {
  const location = useLocation();
  return (
    <Routes>
      <Route path="reset-password" element={<ResetPasswordPage />} />
      <Route path="magic-login" element={<MagicLoginPage />} />
      <Route path="register" element={<AuthPage initialMode="register" />} />
      <Route path="forgot" element={<AuthPage initialMode="forgot" />} />
      <Route path="login" element={<AuthPage initialMode="login" />} />
      {/* Anything else (e.g. an invite link): log in first, then come back. */}
      <Route path="*" element={<Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />} />
    </Routes>
  );
}

export default function App() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="center-screen">Loading…</div>;
  if (!user) return <LoggedOut />;
  const next = new URLSearchParams(location.search).get("next");
  return (
    <Routes>
      {/* Just logged in from a login-type page: go where the user was heading. */}
      {["login", "register", "forgot", "reset-password", "magic-login"].map((p) => (
        <Route key={p} path={p} element={<Navigate to={safeNext(next)} replace />} />
      ))}
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="spending" element={<SpendingPage />} />
        <Route path="money" element={<MoneyPage />} />
        <Route path="money/import" element={<ImportPage />} />
        <Route path="money/import/:id" element={<ImportPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="join/:token" element={<JoinPage />} />
        <Route path="groups/:id" element={<GroupPage />} />
        <Route path="friends/:id" element={<FriendPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
