import { ActivityIcon } from "../icons";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import type { Activity } from "../types";

function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-IN");
}

export default function ActivityFeed({ groupId, limit = 50, version = 0 }: { groupId?: number; limit?: number; version?: number }) {
  const [items, setItems] = useState<Activity[] | null>(null);

  useEffect(() => {
    const q = new URLSearchParams({ limit: String(limit) });
    if (groupId) q.set("group", String(groupId));
    api<Activity[]>(`/activity/?${q}`).then(setItems).catch(() => setItems([]));
  }, [groupId, limit, version]);

  if (!items) return <p className="muted small">Loading…</p>;
  if (items.length === 0) return <div className="empty"><img className="empty-art" src="/empty-expenses.png" alt="" width="132" height="132" /><p>Nothing here yet. Adding an expense, a payment or a comment shows up here.</p></div>;
  return (
    <ul className="activity">
      {items.map((a) => (
        <li key={a.id}>
          <span className="act-icon" aria-hidden="true"><ActivityIcon verb={a.verb} /></span>
          <span className="grow">
            {a.text}
            <span className="when">
              {timeAgo(a.created_at)}
              {a.group && !groupId && a.group_name ? (
                <>
                  {", in "}
                  <Link to={`/groups/${a.group}`}>{a.group_name}</Link>
                </>
              ) : null}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
