import {
  Banknote, BellRing, Car, Clapperboard, FileText, FolderPlus, Heart, HeartPulse, House, Lightbulb, LogOut, MessageCircle,
  Package, Pencil, Plane, Plus, Repeat, RotateCcw, Settings, ShoppingBag, ShoppingCart, StickyNote, Trash2, UserMinus,
  Tag, UserPlus, Users, UtensilsCrossed, type LucideIcon } from "lucide-react-native";
import { isMyCategory } from "./categories";
import { useColors } from "./theme";

/** Same icon choices as the website (frontend/src/icons.tsx). */
const CATEGORY: Record<string, LucideIcon> = {
  general: FileText, food: UtensilsCrossed, groceries: ShoppingCart, transport: Car, travel: Plane, home: House,
  utilities: Lightbulb, entertainment: Clapperboard, shopping: ShoppingBag, health: HeartPulse, other: Package,
};
const GROUP: Record<string, LucideIcon> = { trip: Plane, home: House, couple: Heart, other: Users };
const ACTIVITY: Record<string, LucideIcon> = {
  expense_added: Plus, expense_updated: Pencil, expense_deleted: Trash2, expense_restored: RotateCcw, payment_added: Banknote,
  comment_added: MessageCircle, group_created: FolderPlus, group_updated: Settings, member_added: UserPlus,
  member_removed: UserMinus, member_left: LogOut, expense_repeated: Repeat, payment_reminder: BellRing,
  whiteboard_updated: StickyNote, friend_removed: UserMinus, bill_reminder: BellRing,
};

export function CategoryIcon({ category, payment, size = 20, color }: { category: string; payment?: boolean; size?: number; color?: string }) {
  const c = useColors();
  // Your own categories get a tag; someone else's look like Other.
  const key = category.startsWith("my/") ? (isMyCategory(category) ? "" : "other") : category.split("/")[0];
  const Icon = payment ? Banknote : key === "" ? Tag : (CATEGORY[key] ?? FileText);
  return <Icon size={size} color={color ?? (payment ? c.jade : c.ink2)} strokeWidth={1.75} />;
}
export function GroupIcon({ type, size = 20, color }: { type: string; size?: number; color?: string }) {
  const c = useColors();
  const Icon = GROUP[type] ?? Users;
  return <Icon size={size} color={color ?? c.ink2} strokeWidth={1.75} />;
}
export function ActivityIcon({ verb, size = 16 }: { verb: string; size?: number }) {
  const c = useColors();
  const Icon = ACTIVITY[verb] ?? Plus;
  return <Icon size={size} color={c.ink2} strokeWidth={2} />;
}
