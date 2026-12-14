import { router } from "expo-router";
import { View } from "react-native";
import { ActivityIcon } from "../icons";
import { useColors } from "../theme";
import type { Activity } from "../types";
import { Card, Row } from "./List";
import { Text } from "./Text";

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Feed lines; tapping one opens its expense or group. */
export function ActivityList({ items, inGroup }: { items: Activity[]; inGroup?: boolean }) {
  const c = useColors();
  return (
    <Card>
      {items.map((a, i) => {
        const open = a.expense ? () => router.push(`/expense/${a.expense}`) : a.group && !inGroup ? () => router.push(`/group/${a.group}`) : undefined;
        return (
          <Row key={a.id} first={i === 0} onPress={open}
               left={<View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c.lineSoft, alignItems: "center", justifyContent: "center" }}><ActivityIcon verb={a.verb} /></View>}
               title={a.text} titleLines={3}
               subtitle={<Text variant="small" tone="muted">{timeAgo(a.created_at)}{a.group_name && !inGroup ? `, in ${a.group_name}` : ""}</Text>}
               right={<View />} />
        );
      })}
    </Card>
  );
}
