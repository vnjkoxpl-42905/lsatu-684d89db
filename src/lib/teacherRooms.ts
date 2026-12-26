import {
  BarChart3,
  CreditCard,
  Users,
  LayoutGrid,
  Library,
  MessageSquare,
  Sparkles,
  BookOpenText,
  type LucideIcon,
} from 'lucide-react';

type Room = {
  to: string;
  label: string;
  Icon: LucideIcon;
  /** NavLink `end`: only Today, so exactly one item is ever active. */
  end?: boolean;
};

/**
 * The rooms in the teacher workspace. This list is the only top navigation in
 * the teacher workspace: no `?ws=` switching, no second rail,
 * no per-surface tab bars pretending to be nav.
 *
 * `end` is set on Today alone. Every other room owns a path prefix, so its
 * child routes (library tabs, a student dossier, a thread) keep the parent
 * highlighted, and no two items can be active at once.
 */
export const teacherRooms: Room[] = [
  { to: '/teacher/today', label: 'Today', Icon: LayoutGrid, end: true },
  { to: '/teacher/inbox', label: 'Inbox', Icon: MessageSquare },
  { to: '/teacher/payments', label: 'Payments', Icon: CreditCard },
  { to: '/teacher/students', label: 'Students', Icon: Users },
  { to: '/teacher/library', label: 'Library', Icon: Library },
  { to: '/teacher/tools', label: 'Reading Center', Icon: BookOpenText },
  { to: '/teacher/assistant', label: 'Teaching Assistant', Icon: Sparkles },
  { to: '/teacher/insights', label: 'Insights', Icon: BarChart3 },
];
