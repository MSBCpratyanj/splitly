import { Bell, ChartColumn, History, LayoutDashboard, Moon, Search, Sun, Wallet } from "lucide-react";
import { GroupIcon } from "../icons";
import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { setThemePref } from "../theme";
import { api } from "../api";
import { loadOwnCategories } from "../ownCategories";
import { useAuth } from "../auth";
import { formatMap, formatMoney, mapSign } from "../money";
import type { Converted, Friend, Group } from "../types";
import { AddFriendForm, AddGroupForm } from "./PeopleForms";
import Avatar from "./Avatar";
import Modal from "./Modal";

export interface AppData {
  groups: Group[];
  friends: Friend[];
  refresh: () => Promise<void>;
  version: number; // bumps on every refresh so pages can reload their own data
  /** Show a short message at the bottom, optionally with one action button (e.g. Undo). */
  toast: (message: string, action?: { label: string; run: () => void }) => void;
}

interface ToastState {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

export const useAppData = () => useOutletContext<AppData>();

/** "≈ ₹1,000 in total (ECB rates, 10 Dec)" for balances spread over several currencies. */
/** `label` replaces the "net you owe / you're owed" wording (e.g. for totals that are already one direction). */
export function ConvertedLine({ converted, prefix = "≈", label }: { converted?: Converted | null; prefix?: string; label?: string }) {
  if (!converted) return null;
  if (converted.amount === null)
    return <div className="muted small converted">Total in {converted.currency}: exchange rates not loaded yet</div>;
  const amt = Number(converted.amount);
  const when = converted.as_of ? new Date(converted.as_of + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : null;
  return (
    <div className="muted small converted" title="Estimate using European Central Bank reference rates. Balances stay in their own currencies.">
      {prefix} {formatMoney(Math.abs(amt), converted.currency)} {label ?? (amt < 0 ? "net you owe" : amt > 0 ? "net you're owed" : "net")}
      {when && ` (rates of ${when})`}
      {converted.missing.length > 0 && `; no rate for ${converted.missing.join(", ")}, so it's not included`}
    </div>
  );
}

export function BalanceTag({ balance, owedText = "owes you" }: { balance: Record<string, string>; owedText?: string }) {
  const sign = mapSign(balance);
  if (sign === 0) return <span className="muted small">settled up</span>;
  if (sign === 2) return <span className="small">mixed currencies</span>;
  return (
    <span className={`small ${sign > 0 ? "pos" : "neg"}`}>
      {sign > 0 ? `${owedText} ` : "you owe "}
      {formatMap(balance)}
    </span>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [groups, setGroups] = useState<Group[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [version, setVersion] = useState(0);
  const [modal, setModal] = useState<"group" | "friend" | null>(null);

  const refresh = useCallback(async () => {
    const [g, f] = await Promise.all([api<Group[]>("/groups/"), api<Friend[]>("/friends/")]);
    setGroups(g);
    setFriends(f);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    refresh().catch(() => undefined);
    loadOwnCategories(); // names for your own categories, used in labels everywhere
  }, [refresh]);

  // Unread activity badge: check now, every minute, and after anything changes.
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (location.pathname === "/activity") {
      setUnread(0); // that page marks everything read
      return;
    }
    const check = () => api<{ unread: number }>("/notifications/").then((r) => setUnread(r.unread)).catch(() => undefined);
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [version, location.pathname]);

  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  const toggleTheme = () => {
    const next = dark ? "light" : "dark";
    setThemePref(next);
    setDark(!dark);
  };

  const [q, setQ] = useState("");

  const [toastState, setToastState] = useState<ToastState | null>(null);
  const toast = useCallback((message: string, action?: ToastState["action"]) => {
    const id = Date.now();
    setToastState({ id, message, action });
    setTimeout(() => setToastState((t) => (t?.id === id ? null : t)), action ? 7000 : 3500);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img className="logo" src="/logo-tile.png" alt="" width="30" height="30" /> Splitly
        </NavLink>
        <form
          className="top-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <Search size={16} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all expenses" aria-label="Search all expenses" />
        </form>
        <div className="topbar-right">
          <NavLink to="/search" className="top-icon only-mobile" aria-label="Search">
            <Search size={19} aria-hidden="true" />
          </NavLink>
          <NavLink to="/activity" className="top-icon" aria-label={unread ? `Activity, ${unread} new` : "Activity, nothing new"} title="Activity">
            <Bell size={19} aria-hidden="true" />
            {unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
          </NavLink>
          <button className="top-icon" onClick={toggleTheme} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}>
            {dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
          </button>
          <NavLink to="/profile" className="account" title="Your account">
            {user && <Avatar id={user.id} name={user.name} url={user.avatar_url} />}
            <span className="name">{user?.name}</span>
          </NavLink>
          <button className="btn ghost small" onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      <div className="shell">
        <aside className="sidebar">
          <NavLink to="/" end className="nav-item">
            <span className="glyph"><LayoutDashboard size={18} strokeWidth={1.75} aria-hidden="true" /></span> Dashboard
          </NavLink>
          <NavLink to="/activity" className="nav-item">
            <span className="glyph"><History size={18} strokeWidth={1.75} aria-hidden="true" /></span> Recent activity
          </NavLink>
          <NavLink to="/money" className="nav-item">
            <span className="glyph"><Wallet size={18} strokeWidth={1.75} aria-hidden="true" /></span> Money
          </NavLink>
          <NavLink to="/spending" className="nav-item">
            <span className="glyph"><ChartColumn size={18} strokeWidth={1.75} aria-hidden="true" /></span> Spending
          </NavLink>

          <div className="nav-heading">
            Groups
            <button className="link" onClick={() => setModal("group")} aria-label="Start a new group">New group</button>
          </div>
          {groups.length === 0 && <p className="muted small pad">No groups yet.</p>}
          {groups.map((g) => (
            <NavLink key={g.id} to={`/groups/${g.id}`} className="nav-item">
              <span className="glyph"><GroupIcon type={g.group_type} /></span> {g.name}
            </NavLink>
          ))}

          <div className="nav-heading">
            Friends
            <button className="link" onClick={() => setModal("friend")} aria-label="Add a friend">Add friend</button>
          </div>
          {friends.length === 0 && <p className="muted small pad">No friends yet.</p>}
          {friends.map((f) => (
            <NavLink key={f.id} to={`/friends/${f.id}`} className="nav-item">
              <Avatar id={f.id} name={f.name} url={f.avatar_url} /> {f.name}
            </NavLink>
          ))}
        </aside>
        <main className="content">
          <Outlet context={{ groups, friends, refresh, version, toast } satisfies AppData} />
        </main>
      </div>

      {toastState && (
        <div className="toast" role="status" aria-live="polite" key={toastState.id}>
          <span>{toastState.message}</span>
          {toastState.action && (
            <button
              className="toast-action"
              onClick={() => {
                toastState.action!.run();
                setToastState(null);
              }}
            >
              {toastState.action.label}
            </button>
          )}
          <button className="icon-btn toast-close" aria-label="Dismiss" onClick={() => setToastState(null)}>×</button>
        </div>
      )}

      {modal === "group" && (
        <Modal title="Start a new group" onClose={() => setModal(null)}>
          <AddGroupForm
            onDone={async (g) => {
              setModal(null);
              await refresh();
              navigate(`/groups/${g.id}`);
            }}
          />
        </Modal>
      )}
      {modal === "friend" && (
        <Modal title="Add a friend" onClose={() => setModal(null)}>
          <AddFriendForm
            onDone={async (f) => {
              setModal(null);
              await refresh();
              navigate(`/friends/${f.id}`);
            }}
          />
        </Modal>
      )}
    </div>
  );
}
