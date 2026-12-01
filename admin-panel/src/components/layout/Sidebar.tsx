import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Briefcase,
  Users,
  Package,
  Boxes,
  BarChart3,
  Wallet,
  FileText,
  Settings,
  Tag,
  X,
  Receipt,
  CreditCard,
  CalendarDays,
  UserCheck,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAuth } from '@/context/AuthContext';
import { useEffect, useRef, useState } from 'react';

const NAV_ITEMS = [
  { label: 'Overview', href: '/', icon: LayoutDashboard },
  { label: 'Jobs', href: '/jobs', icon: Briefcase },
  { label: 'Customers', href: '/customers', icon: UserCheck },
  { label: 'Job Types', href: '/job-types', icon: Tag },
  { label: 'Sales', href: '/sales', icon: Receipt },
  { label: 'Pending Payments', href: '/pending-payments', icon: CreditCard },
  { label: 'Allotted Materials', href: '/materials', icon: Boxes },
  { label: 'Staff', href: '/staff', icon: Users },
  { label: 'Attendance', href: '/attendance', icon: CalendarDays },
  { label: 'Inventory', href: '/inventory', icon: Package },
  { label: 'Reports', href: '/reports', icon: BarChart3 },
  { label: 'Salary', href: '/salary', icon: Wallet },
  { label: 'Expenditure', href: '/expenditure', icon: FileText },
  { label: 'Settings', href: '/settings/geofence', icon: Settings },
];

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const { profile } = useAuth();
  const asideRef = useRef<HTMLElement>(null);
  const previouslyFocusedElementRef = useRef<HTMLElement | null>(null);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);

  // Focus trap, Escape close, and focus restoration for mobile drawer
  useEffect(() => {
    if (!isOpen) {
      if (previouslyFocusedElementRef.current) {
        previouslyFocusedElementRef.current.focus();
        previouslyFocusedElementRef.current = null;
      }
      return;
    }

    if (document.activeElement instanceof HTMLElement) {
      previouslyFocusedElementRef.current = document.activeElement;
    }

    const focusTimer = setTimeout(() => {
      if (!asideRef.current) return;
      const focusables = asideRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length > 0) {
        focusables[0].focus();
      }
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (onClose) onClose();
        return;
      }

      if (e.key === 'Tab' && window.innerWidth < 768 && asideRef.current) {
        const focusables = asideRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;

        const firstElement = focusables[0];
        const lastElement = focusables[focusables.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const filteredNavItems = NAV_ITEMS.filter((item) => {
    if (profile?.role === 'receptionist') {
      const adminOnlyPrefixes = ['/staff', '/reports', '/expenditure', '/settings'];
      return !adminOnlyPrefixes.some((prefix) => item.href.startsWith(prefix));
    }
    return true;
  });

  return (
    <>
      {/* Mobile Backdrop (< md) */}
      {isOpen && (
        <button
          aria-label="Close Sidebar Backdrop"
          className="fixed inset-0 z-40 w-full h-full cursor-default bg-admin-bg-dark/80 backdrop-blur-sm md:hidden border-none"
          onClick={onClose}
        />
      )}

      {/* Sidebar Rail / Drawer: w-16 icon rail on md..lg (and 1280@125%=1024px), w-60 on xl+ unless collapsed */}
      <aside
        ref={asideRef}
        role={isOpen ? 'dialog' : undefined}
        aria-modal={isOpen ? 'true' : undefined}
        aria-label="Navigation Sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-50 bg-admin-sidebar-bg flex flex-col shrink-0 overflow-hidden border-r border-white/10 shadow-card transition-all duration-200 ease-in-out',
          'md:sticky md:top-0 md:h-screen md:translate-x-0',
          'w-60',
          desktopCollapsed ? 'md:w-16 xl:w-16' : 'md:w-16 xl:w-60',
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        )}
      >
        {/* Brand Header */}
        <div
          className={cn(
            'h-16 flex items-center border-b border-white/10 shrink-0 px-3',
            desktopCollapsed ? 'justify-between xl:justify-center' : 'justify-between md:justify-center xl:justify-between'
          )}
        >
          <div
            className={cn(
              'flex items-center gap-2.5 min-w-0',
              desktopCollapsed ? 'xl:hidden' : 'md:hidden xl:flex'
            )}
          >
            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0 overflow-hidden p-1 border border-white/10">
              <Image
                src="/logo.webp"
                alt="Digital Solution Logo"
                width={32}
                height={32}
                className="w-full h-full object-contain"
              />
            </div>
            <span className="font-bold text-white tracking-wide text-sm truncate">
              Digital Solution
            </span>
          </div>

          {/* Rail logo icon when collapsed on md..lg */}
          <div
            className={cn(
              'hidden w-8 h-8 rounded-lg bg-white/10 items-center justify-center shrink-0 overflow-hidden p-1 border border-white/10',
              desktopCollapsed ? 'md:flex xl:hidden' : 'md:flex xl:hidden'
            )}
          >
            <Image
              src="/logo.webp"
              alt="Digital Solution"
              width={28}
              height={28}
              className="w-full h-full object-contain"
            />
          </div>

          <button
            type="button"
            onClick={() => setDesktopCollapsed((prev) => !prev)}
            className="hidden xl:inline-flex p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            title={desktopCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            aria-label={desktopCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {desktopCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>

          <button
            className="p-1.5 text-slate-300 hover:text-white md:hidden rounded-lg hover:bg-white/10 transition-colors"
            onClick={onClose}
            aria-label="Close Sidebar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto custom-scrollbar overscroll-contain">
          {filteredNavItems.map((item) => {
            const isActive =
              pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                aria-label={item.label}
                onClick={() => {
                  if (typeof window !== 'undefined' && window.innerWidth < 768 && onClose) {
                    onClose();
                  }
                }}
                className={cn(
                  'flex items-center gap-3 px-2.5 py-2 rounded-lg transition-all duration-150 ease-in-out text-sm font-medium border-l-4',
                  desktopCollapsed ? 'md:justify-center md:px-0 md:border-l-0' : 'md:justify-center md:px-0 md:border-l-0 xl:justify-start xl:px-2.5 xl:border-l-4',
                  isActive
                    ? 'bg-admin-sidebar-active-bg text-admin-sidebar-active border-admin-sidebar-accent-border shadow-sm'
                    : 'text-slate-300 border-transparent hover:bg-white/10 hover:text-white'
                )}
              >
                <Icon
                  size={18}
                  className={cn(
                    'transition-colors duration-150 shrink-0',
                    isActive ? 'text-admin-accent' : 'text-slate-400'
                  )}
                />
                <span
                  className={cn(
                    'truncate',
                    desktopCollapsed ? 'md:hidden' : 'md:hidden xl:inline'
                  )}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* User Footer */}
        <div
          className={cn(
            'p-3 border-t border-white/10 shrink-0 flex items-center gap-2.5 bg-black/10',
            desktopCollapsed ? 'md:justify-center' : 'md:justify-center xl:justify-start'
          )}
        >
          <div
            className="w-8 h-8 rounded-full bg-admin-accent/20 text-indigo-300 flex items-center justify-center font-bold shrink-0 border border-admin-accent/30 text-xs"
            title={profile?.name || 'Admin User'}
          >
            {profile?.name ? profile.name.charAt(0).toUpperCase() : 'A'}
          </div>
          <div
            className={cn(
              'flex-1 min-w-0',
              desktopCollapsed ? 'md:hidden' : 'md:hidden xl:block'
            )}
          >
            <p className="text-xs font-semibold text-white truncate leading-tight">
              {profile?.name || 'Admin User'}
            </p>
            <p className="text-[11px] text-slate-400 capitalize truncate">
              {profile?.role || 'Admin'}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
