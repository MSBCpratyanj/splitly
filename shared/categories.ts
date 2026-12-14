// Shared by the website and the app. Same tree as backend/core/categories.py; keep them in step.
/** Same tree as backend/core/categories.py; keep them in step. Stored as "parent" or "parent/child". */
export const CATEGORY_TREE: Record<string, { label: string; children: Record<string, string> }> = {
  general: { label: "General", children: {} },
  food: { label: "Food & drink", children: { dining: "Dining out", groceries: "Groceries", takeaway: "Takeaway", drinks: "Drinks" } },
  transport: { label: "Transport", children: { taxi: "Taxi & rides", fuel: "Fuel", parking: "Parking & tolls", public: "Bus, metro & train" } },
  travel: { label: "Travel", children: { flights: "Flights", hotel: "Hotel & stays", activities: "Activities" } },
  home: { label: "Home", children: { rent: "Rent", household: "Household supplies", furniture: "Furniture", maintenance: "Repairs & maintenance" } },
  utilities: { label: "Utilities", children: { electricity: "Electricity", water: "Water", internet: "Internet", phone: "Phone", gas: "Gas" } },
  entertainment: { label: "Entertainment", children: { movies: "Movies", events: "Events & tickets", games: "Games", subscriptions: "Subscriptions" } },
  shopping: { label: "Shopping", children: { clothes: "Clothes", electronics: "Electronics", gifts: "Gifts" } },
  health: { label: "Health", children: { medical: "Medical", fitness: "Fitness" } },
  other: { label: "Other", children: {} },
};

/** One of your own categories, as /my-categories/ returns it. Stored on expenses as "my/<id>".
 *  Only you see its name; on shared expenses everyone else sees "Other". */
export interface OwnCategory { id: number; key: string; name: string; budget: { id: number; amount: string; currency: string } | null }

let ownList: OwnCategory[] = [];
let ownNames: Record<string, string> = {};
const ownListeners = new Set<() => void>();
/** Called after loading or changing /my-categories/, so labels everywhere use the names. */
export function setOwnCategories(list: OwnCategory[]) {
  ownList = list;
  ownNames = Object.fromEntries(list.map((c) => [c.key, c.name]));
  ownListeners.forEach((f) => f());
}
export const getOwnCategories = () => ownList;
export const subscribeOwnCategories = (f: () => void) => {
  ownListeners.add(f);
  return () => { ownListeners.delete(f); };
};
export const isOwnCategory = (category: string) => category.startsWith("my/");
/** One of *your* own categories (someone else's shows as "Other"). */
export const isMyCategory = (category: string) => category in ownNames;

/** Main category key; your own categories have no subcategories, so they are their own parent. */
export const parentOf = (category: string) => (isOwnCategory(category) ? category : category.split("/")[0]);

export function categoryLabel(category: string): string {
  if (isOwnCategory(category)) return ownNames[category] ?? "Other"; // someone else's: their name stays private
  const [parent, child] = category.split("/");
  const node = CATEGORY_TREE[parent];
  if (!node) return "Other";
  return child ? (node.children[child] ?? node.label) : node.label;
}
