// Shared by the website and the app: the shapes the API returns.
export type Money = string; // decimal as string, e.g. "12.50"
export type CurrencyMap = Record<string, Money>;

export interface User {
  id: number;
  name: string;
  email: string;
  registered: boolean;
  avatar_url: string | null;
  upi_id: string | null;
}

export interface Me extends User {
  default_currency: string;
  email_notifications: boolean;
  has_password: boolean;
  google_linked: boolean;
}

/** A per-currency balance summed into one currency using ECB rates (estimate, display only). */
export interface Converted {
  currency: string;
  amount: Money | null; // null = exchange rates not loaded yet
  missing: string[]; // currencies with no rate, left out of the total
  as_of: string | null;
}

export interface Friend extends User {
  balance: CurrencyMap; // positive = they owe you
  balance_converted?: Converted | null;
}

export interface Debt {
  from_user: number;
  from_name: string;
  to_user: number;
  to_name: string;
  amount: Money;
  currency: string;
}

export interface Group {
  id: number;
  name: string;
  group_type: "trip" | "home" | "couple" | "other";
  simplify_debts: boolean;
  members: User[];
  my_balance: CurrencyMap;
  created_at: string;
  default_split_type: "equal" | "percent" | "shares";
  default_split: Record<string, string | null>; // user id -> value
  invite_token: string;
}

export interface GroupDetail extends Group {
  balances: { user: number; name: string; currency: string; amount: Money }[];
  debts: Debt[];
  saved_payments: number;
  my_balance_converted: Converted | null;
}

export type SplitType = "equal" | "exact" | "percent" | "shares" | "adjustment" | "itemized";

export interface Item {
  name: string;
  price: string;
  users: number[];
}

export interface Share {
  user: User;
  paid_share: Money;
  owed_share: Money;
  split_value: string | null;
}

export interface Expense {
  id: number;
  group: number | null;
  group_name: string | null;
  description: string;
  cost: Money;
  currency: string;
  date: string;
  category: string;
  notes: string;
  is_payment: boolean;
  split_type: SplitType;
  created_by: User;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  shares: Share[];
  my_net: Money;
  comment_count: number;
  repeat_interval: RepeatInterval;
  next_repeat_date: string | null;
  has_receipt: boolean;
  receipt_name: string;
  items: Item[];
  bill_reminder_days: number | null;
  is_personal: boolean;
  tags: string[];
}

export interface Income {
  id: number;
  description: string;
  amount: Money;
  currency: string;
  date: string;
  category: string;
  category_label: string;
  notes: string;
  tags: string[];
}

export const INCOME_CATEGORIES: Record<string, string> = {
  salary: "Salary", freelance: "Freelance & business", refund: "Refunds & cashback",
  interest: "Interest & dividends", gift: "Gifts", transfer: "From friends & family", other: "Other",
};

export interface ImportedRow {
  id: number;
  date: string;
  description: string;
  merchant: string;
  amount: Money;
  direction: "debit" | "credit";
  suggested_category: string;
  duplicate_of: string | null;
  status: "pending" | "personal" | "income" | "shared" | "skipped";
  expense: number | null;
  income: number | null;
}

export interface StatementImport {
  id: number;
  filename: string;
  currency: string;
  created_at: string;
  skipped_lines: number;
  counts: Record<ImportedRow["status"], number>;
  rows?: ImportedRow[];
}

/** A blank expense to pre-fill the form (duplicate, split an imported row, "Was this shared?"). */
export function templateExpense(fields: Partial<Expense>): Expense {
  return {
    id: 0, group: null, group_name: null, description: "", cost: "0", currency: "INR", date: new Date().toISOString().slice(0, 10),
    category: "general", notes: "", is_payment: false, split_type: "equal", created_by: { id: 0, name: "", email: "", registered: true, avatar_url: null, upi_id: null },
    created_at: "", updated_at: "", deleted_at: null, shares: [], my_net: "0", comment_count: 0, repeat_interval: "never",
    next_repeat_date: null, has_receipt: false, receipt_name: "", items: [], bill_reminder_days: null, is_personal: false, tags: [],
    ...fields,
  };
}

export type RepeatInterval = "never" | "weekly" | "monthly" | "yearly";

export interface Activity {
  id: number;
  verb: string;
  text: string;
  actor: User | null;
  group: number | null;
  group_name: string | null;
  expense: number | null;
  created_at: string;
}

export interface Comment {
  id: number;
  user: User;
  text: string;
  created_at: string;
}

export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD", "JPY"];

/** Answer of login / register / magic link / password change: a new login for this device. */
export interface AuthResult {
  token: string;
  user: Me;
}
