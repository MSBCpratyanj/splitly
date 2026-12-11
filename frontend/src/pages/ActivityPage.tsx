import { useEffect } from "react";
import { api } from "../api";
import ActivityFeed from "../components/ActivityFeed";
import { useAppData } from "../components/Layout";

export default function ActivityPage() {
  const { version } = useAppData();
  // Opening this page counts as reading everything new.
  useEffect(() => {
    api("/notifications/", { method: "POST" }).catch(() => undefined);
  }, [version]);
  return (
    <div className="page">
      <div className="page-head">
        <h1>Recent activity</h1>
      </div>
      <ActivityFeed limit={100} version={version} />
    </div>
  );
}
