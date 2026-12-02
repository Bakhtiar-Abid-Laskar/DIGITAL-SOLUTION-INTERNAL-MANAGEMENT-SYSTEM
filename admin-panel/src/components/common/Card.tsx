import React from 'react';
import { cn } from '../../lib/utils';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  noAccentLine?: boolean;
  stateAccent?: 'danger' | 'warning' | 'info' | 'success';
}

const stateAccentClasses = {
  danger: 'border-t-[3px] border-t-admin-danger',
  warning: 'border-t-[3px] border-t-admin-warning',
  info: 'border-t-[3px] border-t-admin-info',
  success: 'border-t-[3px] border-t-admin-success',
};

export function Card({
  children,
  className,
  noAccentLine: _noAccentLine = true,
  stateAccent,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        'bg-admin-bg-surface border border-admin-border rounded-lg relative overflow-hidden',
        stateAccent && stateAccentClasses[stateAccent],
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('p-4 border-b border-admin-border-subtle', className)} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({ children, className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2 className={cn('text-lg font-bold text-admin-text-primary tracking-tight', className)} {...props}>
      {children}
    </h2>
  );
}

export function CardContent({ children, className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('p-4', className)} {...props}>
      {children}
    </div>
  );
}
