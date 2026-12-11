import { BellRing } from "lucide-react";
import { useState } from "react";
import { api } from "../api";

/** Sends a "please pay me" email + activity line. The server allows one a day per person. */
export default function RemindButton({ userId, name, small }: { userId: number; name: string; small?: boolean }) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "sent" | "error"; msg?: string }>({ kind: "idle" });
  const send = async () => {
    setState({ kind: "busy" });
    try {
      const r = await api<{ detail: string }>("/reminders/", { method: "POST", body: { user: userId } });
      setState({ kind: "sent", msg: r.detail });
    } catch (e) {
      setState({ kind: "error", msg: e instanceof Error ? e.message : "Could not send." });
    }
  };
  if (state.kind === "sent") return <span className="notice small" role="status">Reminder sent</span>;
  return (
    <span className="remind">
      <button className={`btn ${small ? "small" : ""}`} onClick={send} disabled={state.kind === "busy"} title={`Email ${name} a reminder`}>
        <BellRing size={small ? 14 : 16} aria-hidden="true" /> {state.kind === "busy" ? "Sending…" : "Remind"}
      </button>
      {state.kind === "error" && <span className="error small" role="alert">{state.msg}</span>}
    </span>
  );
}
