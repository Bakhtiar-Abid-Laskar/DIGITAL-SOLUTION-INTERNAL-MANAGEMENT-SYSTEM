"use client";

import React from 'react';
import Link from 'next/link';
import { Card } from './Card';
import { cn } from '../../lib/utils';
import { useCountUp } from '../../hooks/useCountUp';

export interface StatCardProps {
  title: string;
  value: number | string;
  detail?: string | React.ReactNode;
  icon?: React.ReactNode;
  tone?: 'primary' | 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'money';
  href?: string;
  onClick?: () => void;
  className?: string;
  formatter?: (val: number) => string;
  animate?: boolean;
}

const toneStyles = {
  primary: 'bg-admin-accent-dim text-admin-accent-text border-admin-accent/20',
  info:    'bg-admin-bg-subtle text-admin-text-secondary border-admin-border-subtle',
  success: 'bg-admin-completed-bg text-admin-completed-fg border-admin-success-border',
  warning: 'bg-admin-pending-bg text-admin-pending-fg border-admin-warning-border',
  danger:  'bg-admin-urgent-bg text-admin-urgent-fg border-admin-danger-border',
  money:   'bg-admin-bg-subtle text-admin-text-primary border-admin-border-subtle',
  neutral: 'bg-admin-bg-subtle text-admin-text-secondary border-admin-border-subtle',
};

export function StatCard({
  title,
  value,
  detail,
  icon,
  tone = 'neutral',
  href,
  onClick,
  className,
  formatter,
  animate = true,
}: StatCardProps) {
  const isNumeric = typeof value === 'number';
  const animatedNumber = useCountUp(isNumeric ? value : 0);

  const displayValue = isNumeric
    ? animate
      ? formatter
        ? formatter(Number(animatedNumber))
        : animatedNumber
      : formatter
        ? formatter(value)
        : value
    : value;

  const isInteractive = Boolean(href || onClick);

  const content = (
    <Card
      className={cn(
        'p-4 border border-admin-border bg-admin-bg-surface',
        isInteractive && 'transition-colors duration-150 hover:bg-admin-bg-subtle cursor-pointer',
        className
      )}
      onClick={onClick}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-admin-text-muted truncate">
            {title}
          </p>
          <p className="mt-2 text-2xl font-bold text-admin-text-primary tracking-tight tabular-nums truncate">
            {displayValue}
          </p>
          {detail && (
            <div className="mt-1 text-xs text-admin-text-secondary truncate">
              {detail}
            </div>
          )}
        </div>
        {icon && (
          <span
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-md border',
              toneStyles[tone]
            )}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
      </div>
    </Card>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent focus-visible:ring-offset-2"
      >
        {content}
      </Link>
    );
  }

  return content;
}
