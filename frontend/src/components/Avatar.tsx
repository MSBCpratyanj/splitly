import { useState } from "react";
import { apiAsset } from "../api";

/** Initials in a soft tint picked from the user id, so the same person always gets the same colour. */
export function initials(name: string) {
  const parts = name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** The person's photo if they uploaded one, otherwise their initials. */
export default function Avatar({ id, name, url, size }: { id: number; name: string; url?: string | null; size?: "lg" | "xl" }) {
  const [broken, setBroken] = useState(false);
  if (url && !broken) {
    return <img className={`avatar photo ${size ?? ""}`} src={apiAsset(url)} alt="" onError={() => setBroken(true)} />;
  }
  return (
    <span className={`avatar t${(id % 6) + 1} ${size ?? ""}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

/** Avatar + name, for lists of people. */
export function Person({ id, name, url, you }: { id: number; name: string; url?: string | null; you?: boolean }) {
  return (
    <span className="person">
      <Avatar id={id} name={name} url={url} />
      <span className="name">{you ? "You" : name}</span>
    </span>
  );
}
