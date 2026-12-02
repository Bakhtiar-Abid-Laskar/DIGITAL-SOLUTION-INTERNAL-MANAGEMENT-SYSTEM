import React from 'react';
import { cn } from '../../lib/utils';

export interface TabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
}

interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}

export function Tabs({ items, activeId, onChange, className }: TabsProps) {
  return (
    <div
      className={cn(
        'bg-admin-bg-surface px-3 py-2.5 rounded-t-lg border-b border-admin-border w-full max-w-full min-w-0',
        className
      )}
    >
      {/* Compact select below md for tab groups with many items */}
      <div className="md:hidden">
        <select
          aria-label="Select tab"
          value={activeId}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-h-[44px] rounded-md border border-admin-border-control bg-admin-bg-surface px-3 text-sm font-medium text-admin-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent focus-visible:border-admin-accent"
        >
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      {/* Wrapping horizontal tabs on md+ (never overflows or scrolls sideways) */}
      <div className="hidden md:flex flex-wrap gap-x-4 gap-y-1.5 min-w-0">
        {items.map((item) => {
          const isActive = activeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              className={cn(
                'py-1.5 text-sm font-medium transition-colors border-b-2 flex items-center gap-1.5 px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent cursor-pointer',
                isActive
                  ? 'border-admin-accent text-admin-accent-text font-semibold'
                  : 'border-transparent text-admin-text-secondary hover:text-admin-text-primary hover:border-admin-border'
              )}
              aria-current={isActive ? 'page' : undefined}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
