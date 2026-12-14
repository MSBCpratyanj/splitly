import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { api, ApiError } from "../api";
import { font, radius, space, useColors } from "../theme";
import { Button } from "./Button";
import { Loading } from "./List";
import { Notice } from "./Screen";
import { Text } from "./Text";
import { timeAgo } from "./ActivityList";

interface Board { text: string; version: number; updated_at: string | null; updated_by: string | null }

/** Shared notes for a group (wifi password, house rules, trip plan). If someone else saved first, nothing typed here is lost. */
export function Whiteboard({ groupId }: { groupId: string }) {
  const c = useColors();
  const [board, setBoard] = useState<Board | null>(null);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<{ kind: "ok" | "error" | "conflict"; msg: string } | null>(null);
  const [theirs, setTheirs] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Board>(`/groups/${groupId}/whiteboard/`).then((b) => { setBoard(b); setText(b.text); }).catch((e) => setStatus({ kind: "error", msg: e.message }));
  }, [groupId]);

  if (!board) return status ? <Notice kind="error">{status.msg}</Notice> : <Loading />;
  const save = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const b = await api<Board>(`/groups/${groupId}/whiteboard/`, { method: "PUT", body: { text, version: board.version } });
      setBoard(b);
      setTheirs(null);
      setStatus({ kind: "ok", msg: "Saved." });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const latest = await api<Board>(`/groups/${groupId}/whiteboard/`);
        setBoard(latest);
        setTheirs(latest.text);
        setStatus({ kind: "conflict", msg: `${latest.updated_by ?? "Someone"} changed the notes while you were editing. Their version is below. Copy what you need into yours, then save again.` });
      } else setStatus({ kind: "error", msg: e instanceof Error ? e.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.m }}>
      <TextInput value={text} onChangeText={setText} multiline maxLength={10000} accessibilityLabel="Group notes"
                 placeholder="Wifi password, house rules, who's bringing what… Everyone in the group can see and edit this." placeholderTextColor={c.muted}
                 style={{ minHeight: 220, textAlignVertical: "top", borderWidth: 1, borderColor: c.line, borderRadius: radius.m, padding: space.m,
                          color: c.ink, backgroundColor: c.inputBg, fontFamily: font.body, fontSize: 16, lineHeight: 23 }} />
      <Text variant="small" tone="muted">
        {board.updated_at ? `Last changed by ${board.updated_by ?? "someone"} ${timeAgo(board.updated_at)}.` : "Nobody has written anything yet."}
      </Text>
      {status && <Notice kind={status.kind === "ok" ? "good" : "error"}>{status.msg}</Notice>}
      {theirs !== null && (
        <View style={{ padding: space.m, borderRadius: radius.m, backgroundColor: c.lineSoft, gap: 4 }}>
          <Text variant="label">Their version</Text>
          <Text selectable>{theirs || "(empty)"}</Text>
        </View>
      )}
      <Button title="Save notes" onPress={save} loading={busy} disabled={text === board.text && theirs === null} />
    </View>
  );
}
