import { Camera, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { api, apiUpload } from "../api";
import { useAuth } from "../auth";
import type { Me } from "../types";
import Avatar from "./Avatar";

/** Upload or remove your profile photo (JPG, PNG or WEBP, up to 2 MB). */
export default function PhotoPicker() {
  const { user, setUser } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (fn: () => Promise<Me>) => {
    setBusy(true);
    setError("");
    try {
      setUser(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update your photo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="photo-picker">
      <Avatar id={user!.id} name={user!.name} url={user!.avatar_url} size="xl" />
      <div>
        <div className="row">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden
                 onChange={(e) => { const f = e.target.files?.[0]; if (f) run(() => apiUpload<Me>("/auth/me/avatar/", f)); e.target.value = ""; }} />
          <button className="btn small" disabled={busy} onClick={() => input.current?.click()}>
            <Camera size={15} aria-hidden="true" /> {busy ? "Uploading…" : user!.avatar_url ? "Change photo" : "Add a photo"}
          </button>
          {user!.avatar_url && (
            <button className="btn small ghost danger" disabled={busy} onClick={() => run(() => api<Me>("/auth/me/avatar/", { method: "DELETE" }))}>
              <Trash2 size={15} aria-hidden="true" /> Remove
            </button>
          )}
        </div>
        <p className="muted small">JPG, PNG or WEBP, up to 2 MB. Friends and group members see it.</p>
        {error && <p className="error small">{error}</p>}
      </div>
    </div>
  );
}
