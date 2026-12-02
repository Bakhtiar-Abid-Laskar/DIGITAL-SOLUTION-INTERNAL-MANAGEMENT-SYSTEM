import React from 'react';
import { cn } from '../../lib/utils';
import { Inbox } from 'lucide-react';
import { Card, CardContent } from './Card';

interface EmptyStateProps {
  icon?: React.ReactNode;
  heading: string;
  subtext?: string;
  action?: React.ReactNode;
  className?: string;
  asCard?: boolean;
}

export function EmptyState({
  icon = <Inbox className="w-10 h-10 text-admin-text-muted" aria-hidden="true" />,
  heading,
  subtext,
  action,
  className,
  asCard = true,
}: EmptyStateProps) {
  const content = (
    <div className={cn('flex flex-col items-center justify-center py-12 px-4 text-center', className)}>
      <div className="mb-3">{icon}</div>
      <h3 className="text-base font-semibold text-admin-text-primary mb-1">{heading}</h3>
      {subtext && <p className="text-sm text-admin-text-secondary max-w-sm mb-5">{subtext}</p>}
      {action && <div>{action}</div>}
    </div>
  );

  if (asCard) {
    return (
      <Card>
        <CardContent>{content}</CardContent>
      </Card>
    );
  }

  return content;
}
