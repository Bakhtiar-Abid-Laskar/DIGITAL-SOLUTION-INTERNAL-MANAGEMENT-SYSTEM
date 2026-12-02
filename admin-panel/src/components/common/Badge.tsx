import React from 'react';
import { cn } from '../../lib/utils';

export type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'neutral' | 'accent';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  children: React.ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

const variants: Record<BadgeVariant, string> = {
  default: 'bg-admin-neutral-dim text-admin-neutral border border-admin-border-subtle',
  neutral: 'bg-admin-neutral-dim text-admin-neutral border border-admin-border-subtle',
  accent:  'bg-admin-progress-bg text-admin-progress-fg border border-admin-info-border',
  success: 'bg-admin-completed-bg text-admin-completed-fg border border-admin-success-border',
  warning: 'bg-admin-pending-bg text-admin-pending-fg border border-admin-warning-border',
  danger:  'bg-admin-urgent-bg text-admin-urgent-fg border border-admin-danger-border',
};

const dotColors: Record<BadgeVariant, string> = {
  default: 'bg-admin-neutral',
  neutral: 'bg-admin-neutral',
  accent:  'bg-admin-progress-fg',
  success: 'bg-admin-completed-fg',
  warning: 'bg-admin-pending-fg',
  danger:  'bg-admin-urgent-fg',
};

export function Badge({ children, variant = 'default', dot = false, className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium tracking-wide',
        variants[variant],
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn('h-1.5 w-1.5 rounded-full shrink-0', dotColors[variant])}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
