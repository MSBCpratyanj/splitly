// Copied from frontend/src/categories.ts (website). Keep the two in step until they move into a shared package.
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

export const parentOf = (category: string) => category.split("/")[0];

export function categoryLabel(category: string): string {
  const [parent, child] = category.split("/");
  const node = CATEGORY_TREE[parent];
  if (!node) return "Other";
  return child ? (node.children[child] ?? node.label) : node.label;
}
