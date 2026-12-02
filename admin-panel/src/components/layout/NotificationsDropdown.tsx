import React, { useState } from 'react';
import { 
  Bell, 
  User, 
  Package, 
  Check, 
  Loader2, 
  Wrench, 
  AlertTriangle, 
  Clock, 
  Calendar, 
  Layers, 
  Banknote, 
  MapPin, 
  ExternalLink,
  CheckCheck
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../common/Button';

export interface NotificationType {
  id: string;
  title: string;
  message: string;
  type: string;
  channel?: string;
  isRead: boolean;
  isImportant: boolean;
  createdAt: string;
  formattedTime: string;
  fullDateTime: string;
  jobId?: string;
  linkUrl?: string;
}

interface NotificationsDropdownProps {
  onClose: () => void;
  notifications: NotificationType[];
  onMarkAllRead: () => Promise<void> | void;
  onNotificationClick: (id: string, linkUrl?: string, jobId?: string) => void;
}

type TabType = 'all' | 'unread' | 'important';

const getNotificationBadge = (type: string, isImportant: boolean) => {
  const normalized = (type || '').toLowerCase();

  if (isImportant || normalized === 'urgent') {
    return {
      icon: <AlertTriangle size={15} className="text-admin-urgent-fg" />,
      bg: 'bg-admin-urgent-bg border-admin-urgent-border text-admin-urgent-fg',
      label: 'Urgent'
    };
  }

  if (normalized.includes('job') || normalized === 'job_assigned' || normalized === 'job_status') {
    return {
      icon: <Wrench size={15} className="text-admin-progress-text" />,
      bg: 'bg-admin-progress-bg border-admin-progress-border text-admin-progress-text',
      label: 'Repair Job'
    };
  }

  if (normalized.includes('inventory') || normalized.includes('stock') || normalized === 'low_stock') {
    return {
      icon: <Package size={15} className="text-admin-waiting-text" />,
      bg: 'bg-admin-waiting-bg border-admin-waiting-border text-admin-waiting-text',
      label: 'Inventory'
    };
  }

  if (normalized.includes('late') || normalized.includes('attendance')) {
    return {
      icon: <Clock size={15} className="text-admin-accent-text" />,
      bg: 'bg-admin-accent-subtle border-admin-border text-admin-accent-text',
      label: 'Attendance'
    };
  }

  if (normalized.includes('leave')) {
    return {
      icon: <Calendar size={15} className="text-admin-progress-text" />,
      bg: 'bg-admin-progress-bg border-admin-progress-border text-admin-progress-text',
      label: 'Leave'
    };
  }

  if (normalized.includes('material')) {
    return {
      icon: <Layers size={15} className="text-admin-completed-text" />,
      bg: 'bg-admin-completed-bg border-admin-completed-border text-admin-completed-text',
      label: 'Materials'
    };
  }

  if (normalized.includes('salary') || normalized.includes('finance') || normalized.includes('payment') || normalized.includes('advance')) {
    return {
      icon: <Banknote size={15} className="text-admin-completed-text" />,
      bg: 'bg-admin-completed-bg border-admin-completed-border text-admin-completed-text',
      label: 'Finance'
    };
  }

  if (normalized.includes('onsite')) {
    return {
      icon: <MapPin size={15} className="text-admin-progress-text" />,
      bg: 'bg-admin-progress-bg border-admin-progress-border text-admin-progress-text',
      label: 'Onsite'
    };
  }

  if (normalized.includes('staff')) {
    return {
      icon: <User size={15} className="text-admin-accent-text" />,
      bg: 'bg-admin-accent-subtle border-admin-border text-admin-accent-text',
      label: 'Staff'
    };
  }

  return {
    icon: <Bell size={15} className="text-admin-text-secondary" />,
    bg: 'bg-admin-bg-subtle border-admin-border text-admin-text-secondary',
    label: 'System'
  };
};

export function NotificationsDropdown({ 
  onClose, 
  notifications, 
  onMarkAllRead, 
  onNotificationClick 
}: NotificationsDropdownProps) {
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [isMarking, setIsMarking] = useState(false);

  const unreadCount = notifications.filter(n => !n.isRead).length;
  const importantCount = notifications.filter(n => n.isImportant).length;

  const filtered = notifications.filter(n => {
    if (activeTab === 'unread') return !n.isRead;
    if (activeTab === 'important') return n.isImportant;
    return true;
  });

  const handleMarkAllRead = async () => {
    try {
      setIsMarking(true);
      await onMarkAllRead();
    } finally {
      setIsMarking(false);
    }
  };

  return (
    <div
      className="absolute top-full right-0 mt-2 w-[340px] sm:w-[420px] bg-admin-bg-surface border border-admin-border rounded-lg shadow-overlay z-50 overflow-hidden flex flex-col"
      role="dialog"
      aria-label="Notifications"
    >
      {/* Header */}
      <div className="px-4 pt-3.5 pb-2 border-b border-admin-border bg-admin-bg-subtle">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-admin-text-primary text-base">Notifications</h3>
            {unreadCount > 0 && (
              <span className="bg-admin-accent-subtle text-admin-accent-text border border-admin-border px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums">
                {unreadCount} new
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={isMarking}
              className="text-xs font-medium text-admin-accent-text hover:underline transition-colors inline-flex items-center gap-1 min-h-[32px] px-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent disabled:opacity-50 cursor-pointer"
            >
              {isMarking ? <Loader2 size={12} className="animate-spin" /> : <CheckCheck size={13} />}
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2">
          {(['all', 'unread', 'important'] as TabType[]).map((tab) => {
            const count = tab === 'all'
              ? notifications.length
              : tab === 'unread'
                ? unreadCount
                : importantCount;

            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={cn(
                  "px-3 min-h-[36px] text-xs font-medium rounded-md transition-colors capitalize flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent cursor-pointer",
                  activeTab === tab
                    ? "bg-admin-bg-surface text-admin-text-primary border border-admin-border font-semibold"
                    : "text-admin-text-secondary hover:text-admin-text-primary hover:bg-admin-bg-hover"
                )}
              >
                <span>{tab}</span>
                {count > 0 && (
                  <span className={cn(
                    "px-1.5 py-0.5 rounded-full text-[10px] tabular-nums",
                    activeTab === tab
                      ? "bg-admin-bg-subtle text-admin-text-secondary"
                      : "bg-admin-bg-surface text-admin-text-muted border border-admin-border"
                  )}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Notifications List */}
      <div className="max-h-[380px] sm:max-h-[440px] overflow-y-auto divide-y divide-admin-border p-1.5 scrollbar-thin">
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center flex flex-col items-center justify-center">
            <div className="w-11 h-11 rounded-lg bg-admin-bg-subtle border border-admin-border flex items-center justify-center text-admin-text-muted mb-3">
              <Bell size={20} />
            </div>
            <p className="text-sm font-semibold text-admin-text-primary">
              {activeTab === 'unread'
                ? "All caught up"
                : activeTab === 'important'
                  ? "No urgent alerts"
                  : "No notifications yet"}
            </p>
            <p className="text-xs text-admin-text-secondary mt-1 max-w-[240px]">
              {activeTab === 'unread'
                ? "There are no unread notifications right now."
                : "Activity and status updates will appear here in real time."}
            </p>
          </div>
        ) : (
          filtered.map(n => {
            const badge = getNotificationBadge(n.type, n.isImportant);

            return (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  onNotificationClick(n.id, n.linkUrl, n.jobId);
                  if (n.jobId || n.linkUrl) {
                    onClose();
                  }
                }}
                className={cn(
                  "w-full text-left flex items-start gap-3 p-3 rounded-md transition-colors hover:bg-admin-bg-hover group relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent",
                  !n.isRead && "bg-admin-accent-subtle/40"
                )}
              >
                {/* Badge Icon */}
                <div className={cn(
                  "p-2 rounded-md border shrink-0 mt-0.5",
                  badge.bg
                )}>
                  {badge.icon}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className={cn(
                      "text-sm leading-tight truncate",
                      !n.isRead ? "font-semibold text-admin-text-primary" : "font-medium text-admin-text-secondary"
                    )}>
                      {n.title}
                    </p>
                    <span
                      className="text-[11px] text-admin-text-muted shrink-0 whitespace-nowrap tabular-nums"
                      title={n.fullDateTime}
                    >
                      {n.formattedTime}
                    </span>
                  </div>

                  <p className="text-xs text-admin-text-secondary mt-1 leading-snug break-words line-clamp-2">
                    {n.message}
                  </p>

                  {(n.jobId || n.linkUrl) && (
                    <div className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-admin-accent-text">
                      <span>View details</span>
                      <ExternalLink size={11} />
                    </div>
                  )}
                </div>

                {/* Static Unread Dot */}
                {!n.isRead && (
                  <div className="shrink-0 pt-1.5">
                    <span
                      className="w-2 h-2 rounded-full bg-admin-accent block"
                      aria-label="Unread notification"
                    />
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="p-2.5 border-t border-admin-border bg-admin-bg-subtle flex items-center justify-between gap-2">
        <span className="text-xs text-admin-text-secondary px-2 tabular-nums">
          {notifications.length} total notifications
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleMarkAllRead}
          disabled={isMarking || notifications.every(n => n.isRead)}
          className="text-xs"
        >
          {isMarking ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <Check className="w-3.5 h-3.5 mr-1.5" />}
          Mark all read
        </Button>
      </div>
    </div>
  );
}

