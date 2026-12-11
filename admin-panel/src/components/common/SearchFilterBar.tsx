import React from 'react';
import { Card } from './Card';
import { Input } from './Input';
import { Button } from './Button';
import { Search, X } from 'lucide-react';
import { cn } from '../../lib/utils';

export const FILTER_FIELD_CLASSES = {
  month: 'w-full sm:w-auto sm:min-w-[210px] shrink-0',
  datePair: 'grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto shrink-0',
  date: 'w-full sm:w-[164px] shrink-0',
  select: 'w-full sm:w-auto sm:min-w-[184px] shrink-0',
} as const;

export interface SearchFilterBarProps extends React.HTMLAttributes<HTMLDivElement> {
  searchQuery?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  onClearFilters?: () => void;
  showClearButton?: boolean;
  className?: string;
}

export function SearchFilterBar({
  searchQuery,
  onSearchChange,
  searchPlaceholder = "Search...",
  children,
  actions,
  onClearFilters,
  showClearButton = false,
  className,
  ...props
}: SearchFilterBarProps) {
  const hasSearch = typeof searchQuery === 'string' && typeof onSearchChange === 'function';

  return (
    <Card 
      noAccentLine 
      className={cn("p-4 flex flex-wrap gap-3 items-center justify-between bg-admin-bg-surface border border-admin-border rounded-lg shadow-xs shrink-0 w-full max-w-full min-w-0", className)} 
      {...props}
    >
      <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
        {hasSearch && (
          <div className="relative w-full min-w-0 sm:flex-1 sm:min-w-[200px] sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-text-muted pointer-events-none" size={16} />
            <Input
              type="text"
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="pl-9 pr-11 text-sm"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-admin-text-muted hover:text-admin-text-primary rounded-md hover:bg-admin-bg-hover transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
                aria-label="Clear search"
                title="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>
        )}
        {children}
        {showClearButton && onClearFilters && (
          <Button 
            variant="ghost" 
            size="sm" 
            onClick={onClearFilters} 
            leftIcon={<X size={14} />}
            className="h-10 text-admin-text-secondary hover:text-admin-text-primary"
          >
            Clear Filters
          </Button>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
          {actions}
        </div>
      )}
    </Card>
  );
}
