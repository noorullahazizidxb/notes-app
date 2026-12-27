import { BookMarked, Heart, Settings } from 'lucide-react';

export type NavItem = {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
};

export const NAV_ITEMS: NavItem[] = [
  { label: 'Notes', to: '/notes', icon: BookMarked },
  { label: 'Favorites', to: '/favorites', icon: Heart },
  { label: 'Settings', to: '/settings', icon: Settings },
];

/** Whether a nav item represents the current route (shared by desktop nav and mobile drawer). */
export const isNavItemActive = (item: NavItem, pathname: string): boolean =>
  pathname === item.to ||
  (pathname === '/' && item.to === '/notes') ||
  // Editing a note belongs to the notes list.
  (item.to === '/notes' && pathname.startsWith('/editor'));
