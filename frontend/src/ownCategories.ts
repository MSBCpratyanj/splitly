// Same as mobile/src/ownCategories.ts. Keep the two in step.
import { useSyncExternalStore } from "react";
import { api } from "./api";
import { getOwnCategories, setOwnCategories, subscribeOwnCategories, type OwnCategory } from "./categories";

/** Load your own categories (after login, and after changing them). */
export async function loadOwnCategories() {
  try {
    setOwnCategories(await api<OwnCategory[]>("/my-categories/"));
  } catch {
    /* labels fall back to "Your category" until the next try */
  }
}

/** Make a category, optionally with a monthly limit. Returns it, already added to the list. */
export async function createOwnCategory(name: string, limit?: string, currency?: string) {
  const c = await api<OwnCategory>("/my-categories/", { method: "POST", body: { name: name.trim(), ...(limit ? { limit, currency } : {}) } });
  setOwnCategories([...getOwnCategories(), c].sort((a, b) => a.name.localeCompare(b.name)));
  return c;
}

export const useOwnCategories = () => useSyncExternalStore(subscribeOwnCategories, getOwnCategories, getOwnCategories);
