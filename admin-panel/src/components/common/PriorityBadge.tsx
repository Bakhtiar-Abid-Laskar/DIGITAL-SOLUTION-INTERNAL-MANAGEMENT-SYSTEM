import React from 'react';
import { Badge } from './Badge';
import { getPriorityBadgeConfig } from '@repairshop/shared';

interface PriorityBadgeProps {
  priority: string;
}

export function PriorityBadge({ priority }: PriorityBadgeProps) {
  const { label, variant } = getPriorityBadgeConfig(priority);
  return (
    <Badge variant={variant} dot={variant === 'danger'}>
      {label}
    </Badge>
  );
}
