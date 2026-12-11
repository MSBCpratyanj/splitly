import { QrCode, Smartphone } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { formatMoney } from "../money";
import Modal from "./Modal";

/** A standard UPI deep link (NPCI format). Splitly never handles the money; the UPI app does. */
export function upiLink(upiId: string, name: string, amount: string, note: string) {
  const p: Record<string, string> = { pa: upiId, pn: name, am: Number(amount).toFixed(2), cu: "INR", tn: note.slice(0, 50) };
  return "upi://pay?" + Object.entries(p).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

const isPhone = () => window.matchMedia("(pointer: coarse)").matches;

/**
 * "Pay with UPI" for an INR debt. Phones open the UPI app straight away; computers show a QR code
 * to scan with a phone. Afterwards the person records the payment in Splitly themselves.
 */
export default function UpiPay({ upiId, name, amount, currency, note, onRecord, small }: {
  upiId: string | null | undefined;
  name: string;
  amount: string;
  currency: string;
  note: string;
  onRecord: () => void;
  small?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState("");
  const link = upiId ? upiLink(upiId, name, amount, note) : "";

  useEffect(() => {
    if (open && link) QRCode.toDataURL(link, { width: 240, margin: 1 }).then(setQr).catch(() => setQr(""));
  }, [open, link]);

  if (!upiId || currency !== "INR" || Number(amount) <= 0) return null;

  return (
    <>
      {isPhone() ? (
        <a className={`btn accent ${small ? "small" : ""}`} href={link} onClick={() => setTimeout(() => setOpen(true), 800)}>
          <Smartphone size={small ? 14 : 16} aria-hidden="true" /> Pay with UPI
        </a>
      ) : (
        <button className={`btn accent ${small ? "small" : ""}`} onClick={() => setOpen(true)}>
          <QrCode size={small ? 14 : 16} aria-hidden="true" /> Pay with UPI
        </button>
      )}
      {open && (
        <Modal title={`Pay ${name} with UPI`} onClose={() => setOpen(false)}>
          <div className="upi">
            <p className="upi-amount">{formatMoney(amount, "INR")}</p>
            <p className="muted small">to {upiId}</p>
            {!isPhone() && (qr ? <img src={qr} alt={`UPI QR code to pay ${name} ${formatMoney(amount, "INR")}`} className="upi-qr" /> : <p className="muted">Making the QR code…</p>)}
            <p className="small">
              {isPhone() ? "Finish the payment in your UPI app, then come back here." : "Scan with any UPI app (Google Pay, PhonePe, Paytm, BHIM)."}
            </p>
            <div className="row">
              <button className="btn primary" onClick={() => { setOpen(false); onRecord(); }}>I've paid, record it</button>
              <a className="btn" href={link}>Open UPI app</a>
            </div>
            <p className="muted small">Splitly doesn't move money. Recording the payment just updates your balance.</p>
          </div>
        </Modal>
      )}
    </>
  );
}
