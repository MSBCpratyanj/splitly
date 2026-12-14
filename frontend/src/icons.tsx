/** All app icons come from Lucide (lucide-react). No emoji anywhere in the UI. */
import {
  Tag,
  Banknote,
  BellRing,
  Car,
  Clapperboard,
  FileText,
  FolderPlus,
  Heart,
  HeartPulse,
  House,
  Lightbulb,
  LogOut,
  MessageCircle,
  Package,
  Pencil,
  Plane,
  Plus,
  Repeat,
  RotateCcw,
  Settings,
  ShoppingBag,
  ShoppingCart,
  StickyNote,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { isMyCategory } from "./categories";

export const CATEGORY_ICON: Record<string, LucideIcon> = {
  general: FileText,
  food: UtensilsCrossed,
  groceries: ShoppingCart,
  transport: Car,
  travel: Plane,
  home: House,
  utilities: Lightbulb,
  entertainment: Clapperboard,
  shopping: ShoppingBag,
  health: HeartPulse,
  other: Package,
};

export const GROUP_ICON: Record<string, LucideIcon> = { trip: Plane, home: House, couple: Heart, other: Users };

export const ACTIVITY_ICON: Record<string, LucideIcon> = {
  expense_added: Plus,
  expense_updated: Pencil,
  expense_deleted: Trash2,
  expense_restored: RotateCcw,
  payment_added: Banknote,
  comment_added: MessageCircle,
  group_created: FolderPlus,
  group_updated: Settings,
  member_added: UserPlus,
  member_removed: UserMinus,
  member_left: LogOut,
  expense_repeated: Repeat,
  payment_reminder: BellRing,
  whiteboard_updated: StickyNote,
  friend_removed: UserMinus,
};

type IconProps = { size?: number; className?: string };

export function CategoryIcon({ category, payment, size = 18, className }: IconProps & { category: string; payment?: boolean }) {
  // Your own categories get a tag; someone else's look like Other.
  const key = category.startsWith("my/") ? (isMyCategory(category) ? "" : "other") : category.split("/")[0];
  const Icon = payment ? Banknote : key === "" ? Tag : (CATEGORY_ICON[key] ?? FileText);
  return <Icon size={size} strokeWidth={1.75} className={className} aria-hidden="true" />;
}

export function GroupIcon({ type, size = 18, className }: IconProps & { type: string }) {
  const Icon = GROUP_ICON[type] ?? Users;
  return <Icon size={size} strokeWidth={1.75} className={className} aria-hidden="true" />;
}

export function ActivityIcon({ verb, size = 15 }: IconProps & { verb: string }) {
  const Icon = ACTIVITY_ICON[verb] ?? Plus;
  return <Icon size={size} strokeWidth={2} aria-hidden="true" />;
}
