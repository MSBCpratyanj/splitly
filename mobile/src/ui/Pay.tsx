import { BellRing, Smartphone } from "lucide-react-native";
import { useState } from "react";
import { Linking, View } from "react-native";
import { api } from "../api";
import { formatMoney } from "../money";
import { space, useColors } from "../theme";
import { Button } from "./Button";
import { Sheet } from "./Sheet";
import { Text } from "./Text";

/** A standard UPI deep link (NPCI format). Splitly never touches the money; the UPI app does. */
export function upiLink(upiId: string, name: string, amount: string, note: string) {
  const p: Record<string, string> = { pa: upiId, pn: name, am: Number(amount).toFixed(2), cu: "INR", tn: note.slice(0, 50) };
  return "upi://pay?" + Object.entries(p).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

/**
 * "Pay with UPI" for an INR debt to someone who has added their UPI ID. Opens the phone's UPI app (Google Pay, PhonePe…),
 * then, back in Splitly, offers to record the payment. Shows nothing when UPI doesn't apply.
 */
export function UpiPayButton({ upiId, name, amount, currency, note, onRecord, small }: {
  upiId: string | null | undefined; name: string; amount: string; currency: string; note: string; onRecord: () => void; small?: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  if (!upiId || currency !== "INR" || Number(amount) <= 0) return null;
  const link = upiLink(upiId, name, amount, note);
  const pay = async () => {
    setError("");
    try {
      await Linking.openURL(link);
    } catch {
      setError("No UPI app found on this phone. Install Google Pay, PhonePe, Paytm or BHIM, or pay another way and record it.");
    }
    setOpen(true);
  };
  return (
    <>
      <Button kind="accent" small={small} title="Pay with UPI" accessibilityLabel={`Pay ${name} ${formatMoney(amount, "INR")} with UPI`}
              icon={<Smartphone size={small ? 15 : 17} color="#1e2b2f" />} onPress={pay} />
      <Sheet visible={open} title={`Pay ${name}`} onClose={() => setOpen(false)}>
        <View style={{ gap: space.m, alignItems: "center", paddingVertical: space.s }}>
          <Text variant="title">{formatMoney(amount, "INR")}</Text>
          <Text tone="muted">to {upiId}</Text>
          {error ? <Text tone="error" style={{ textAlign: "center" }}>{error}</Text> : <Text style={{ textAlign: "center" }}>Finish the payment in your UPI app, then record it here.</Text>}
        </View>
        <Button title="I've paid, record it" onPress={() => { setOpen(false); onRecord(); }} />
        {!error && <Button kind="secondary" title="Open UPI app again" onPress={pay} />}
        <Text variant="small" tone="muted" style={{ textAlign: "center", color: c.muted }}>Splitly doesn't move money. Recording the payment just updates your balance.</Text>
      </Sheet>
    </>
  );
}

/** Emails someone who owes you a friendly reminder. The server allows one a day per person. */
export function RemindButton({ userId, name, small }: { userId: number; name: string; small?: boolean }) {
  const c = useColors();
  const [state, setState] = useState<{ kind: "idle" | "busy" | "sent" | "error"; msg?: string }>({ kind: "idle" });
  const send = async () => {
    setState({ kind: "busy" });
    try {
      await api("/reminders/", { method: "POST", body: { user: userId } });
      setState({ kind: "sent" });
    } catch (e) {
      setState({ kind: "error", msg: e instanceof Error ? e.message : "Could not send." });
    }
  };
  if (state.kind === "sent") return <Text variant="small" tone="good" accessibilityLiveRegion="polite">Reminder sent to {name}</Text>;
  return (
    <View style={{ gap: 4 }}>
      <Button kind="secondary" small={small} title="Remind" accessibilityLabel={`Email ${name} a reminder`} loading={state.kind === "busy"}
              icon={<BellRing size={small ? 15 : 17} color={c.ink} />} onPress={send} />
      {state.kind === "error" && <Text variant="small" tone="error">{state.msg}</Text>}
    </View>
  );
}
