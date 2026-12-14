// Shared by the website (frontend/) and the app (mobile/): one copy, so both always split money the same way.
// The server (backend/core/services.py) is the source of truth; this mirrors it for live previews.
import type { CurrencyMap, SplitType } from "./types";

export function formatMoney(amount: string | number, currency: string): string {
  const n = typeof amount === "string" ? Number(amount) : amount;
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

/** "₹200.00 + $10.00" for a per-currency map, using absolute values. */
export function formatMap(map: CurrencyMap): string {
  return Object.entries(map)
    .map(([cur, amt]) => formatMoney(Math.abs(Number(amt)), cur))
    .join(" + ");
}

export function mapSign(map: CurrencyMap): number {
  const vals = Object.values(map).map(Number);
  if (vals.every((v) => v === 0)) return 0;
  if (vals.every((v) => v >= 0)) return 1;
  if (vals.every((v) => v <= 0)) return -1;
  return 2; // mixed currencies with different directions
}

const toCents = (v: string | number) => Math.round(Number(v || 0) * 100);

/**
 * Largest-remainder split in integer cents. Mirrors the server (core/splits.py)
 * so the form can show a live preview; the server's numbers are what get saved.
 */
export function divideByWeight(totalCents: number, weights: Map<number, number>): Map<number, number> | null {
  const sum = [...weights.values()].reduce((a, b) => a + b, 0);
  if (sum <= 0) return null;
  const out = new Map<number, number>();
  const rems: [number, number][] = [];
  let given = 0;
  for (const [id, w] of weights) {
    const raw = (w / sum) * totalCents;
    const base = Math.floor(raw + 1e-9);
    out.set(id, base);
    given += base;
    if (w > 0) rems.push([id, raw - base]);
  }
  rems.sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  let left = totalCents - given;
  for (let i = 0; left > 0 && rems.length; i++, left--) {
    const id = rems[i % rems.length][0];
    out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

export interface SplitPreview {
  owed: Map<number, number>; // cents
  error: string | null;
}

export function previewSplit(type: SplitType, total: string, values: Map<number, string>): SplitPreview {
  const totalCents = toCents(total);
  const empty = { owed: new Map<number, number>() };
  if (totalCents <= 0) return { ...empty, error: "Enter an amount." };
  if (values.size === 0) return { ...empty, error: "Choose who to split with." };

  if (type === "equal") {
    return { owed: divideByWeight(totalCents, new Map([...values.keys()].map((k) => [k, 1])))!, error: null };
  }
  if (type === "exact") {
    const owed = new Map([...values].map(([k, v]) => [k, toCents(v)]));
    const diff = totalCents - [...owed.values()].reduce((a, b) => a + b, 0);
    return { owed, error: diff === 0 ? null : `${(Math.abs(diff) / 100).toFixed(2)} ${diff > 0 ? "left to assign" : "over the total"}` };
  }
  if (type === "percent") {
    const pcts = new Map([...values].map(([k, v]) => [k, Number(v || 0)]));
    const sum = [...pcts.values()].reduce((a, b) => a + b, 0);
    const owed = divideByWeight(totalCents, pcts) ?? new Map();
    return { owed, error: Math.abs(sum - 100) < 0.001 ? null : `Percentages add up to ${+sum.toFixed(3)}%, not 100%` };
  }
  if (type === "shares") {
    const owed = divideByWeight(totalCents, new Map([...values].map(([k, v]) => [k, Number(v || 0)])));
    return owed ? { owed, error: null } : { ...empty, error: "Give at least one person a share." };
  }
  // adjustment: extras per person, rest split equally
  const adj = new Map([...values].map(([k, v]) => [k, toCents(v)]));
  const rest = totalCents - [...adj.values()].reduce((a, b) => a + b, 0);
  if (rest < 0) return { ...empty, error: "Adjustments are more than the total." };
  const eq = divideByWeight(rest, new Map([...values.keys()].map((k) => [k, 1])))!;
  return { owed: new Map([...adj].map(([k, v]) => [k, v + (eq.get(k) ?? 0)])), error: null };
}

export const centsToString = (c: number) => (c / 100).toFixed(2);

/** Itemized preview, mirrors core/splits.py compute_itemized. Tax/tip/discount shared by item subtotal. */
export function previewItemized(total: string, items: { price: string; users: number[] }[]): SplitPreview {
  const totalCents = toCents(total);
  const empty = { owed: new Map<number, number>() };
  if (totalCents <= 0) return { ...empty, error: "Enter the bill total." };
  if (items.length === 0) return { ...empty, error: "Add at least one item." };
  const owed = new Map<number, number>();
  for (const [i, it] of items.entries()) {
    const price = toCents(it.price);
    if (price <= 0) return { ...empty, error: `Item ${i + 1} needs a price.` };
    if (it.users.length === 0) return { ...empty, error: `Choose who shared item ${i + 1}.` };
    const parts = divideByWeight(price, new Map([...new Set(it.users)].map((u) => [u, 1])))!;
    for (const [u, c] of parts) owed.set(u, (owed.get(u) ?? 0) + c);
  }
  const subtotal = [...owed.values()].reduce((a, b) => a + b, 0);
  const extra = totalCents - subtotal;
  if (extra !== 0) {
    const spread = divideByWeight(Math.abs(extra), owed)!;
    for (const [u, c] of spread) owed.set(u, owed.get(u)! + Math.sign(extra) * c);
  }
  return { owed, error: null };
}
