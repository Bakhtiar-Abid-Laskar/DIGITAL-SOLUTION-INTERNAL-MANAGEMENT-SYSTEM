'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SlidersHorizontal, MapPin, MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';

interface SettingsTabItem {
  label: string;
  description: string;
  href: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  matchExact?: boolean;
}

const SETTINGS_TABS: SettingsTabItem[] = [
  {
    label: 'General & Profile',
    description: 'Profile, shop & push',
    href: '/settings',
    icon: SlidersHorizontal,
    matchExact: true,
  },
  {
    label: 'Geofence & Attendance',
    description: 'Shop GPS & radius',
    href: '/settings/geofence',
    icon: MapPin,
  },
  {
    label: 'WhatsApp Gateway',
    description: 'Session, alerts & outbox',
    href: '/settings/whatsapp',
    icon: MessageCircle,
  },
];

export function SettingsNav() {
  const pathname = usePathname();
  const { role } = useAuth();

  if (role && role !== 'admin') {
    return null;
  }

  return (
    <nav
      aria-label="Settings sections"
      className="w-full max-w-full bg-admin-bg-surface border border-admin-border rounded-xl p-1.5 shadow-subtle"
    >
      <div className="flex flex-wrap gap-1.5">
        {SETTINGS_TABS.map((tab) => {
          const isActive = tab.matchExact
            ? pathname === tab.href
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const Icon = tab.icon;

          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-150 min-w-0 flex-1 sm:flex-initial',
                isActive
                  ? 'bg-admin-accent text-white shadow-xs'
                  : 'text-admin-text-secondary hover:text-admin-text-primary hover:bg-admin-bg-subtle'
              )}
            >
              <Icon
                size={16}
                className={cn(
                  'shrink-0',
                  isActive ? 'text-white' : 'text-admin-text-muted'
                )}
              />
              <span className="truncate">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
