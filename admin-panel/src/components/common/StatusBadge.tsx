import React from 'react';
import { Badge } from './Badge';
import { getStatusBadgeConfig } from '@repairshop/shared';

export interface StatusBadgeProps {
  status: string;
  dot?: boolean;
}

export function StatusBadge({ status, dot = true }: StatusBadgeProps) {
  const { label, variant } = getStatusBadgeConfig(status);
  return (
    <Badge variant={variant} dot={dot}>
      {label}
    </Badge>
  );
}
