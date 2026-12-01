import React from 'react';
import { Card } from './Card';
import { cn } from '../../lib/utils';
import { DataTableSkeleton } from './Skeleton';

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  /** Tailwind percentage width on md+ tables (e.g. "w-[22%]") */
  width?: string;
  align?: 'left' | 'center' | 'right';
  /** Hide column below the given breakpoint on md+ table view */
  hideBelow?: 'lg' | 'xl';
  /** Hide column from the auto-generated mobile card when renderMobileCard is omitted */
  hideOnMobile?: boolean;
  mobileLabel?: string;
  headerClassName?: string;
  cellClassName?: string;
  cell: (row: T, index: number) => React.ReactNode;
}

export interface DataTableProps<T = Record<string, unknown>>
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  children?: React.ReactNode;
  data?: T[];
  columns?: DataTableColumn<T>[];
  keyExtractor?: (row: T, index: number) => string;
  renderMobileCard?: (row: T, index: number) => React.ReactNode;
  onRowClick?: (row: T, index: number) => void;
  rowClassName?: (row: T, index: number) => string | undefined;
  footer?: React.ReactNode;
  isLoading?: boolean;
  skeletonRows?: number;
  skeletonCols?: number;
  isEmpty?: boolean;
  emptyState?: React.ReactNode;
  className?: string;
  tableClassName?: string;
}

function getHideBelowClass(hideBelow?: 'lg' | 'xl'): string {
  if (hideBelow === 'lg') return 'hidden lg:table-cell';
  if (hideBelow === 'xl') return 'hidden xl:table-cell';
  return '';
}

function getAlignClass(align: 'left' | 'center' | 'right' = 'left'): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  return 'text-left';
}

export function DataTable<T = Record<string, unknown>>({
  children,
  data,
  columns,
  keyExtractor,
  renderMobileCard,
  onRowClick,
  rowClassName,
  footer,
  isLoading = false,
  skeletonRows = 5,
  skeletonCols = 5,
  isEmpty,
  emptyState,
  className,
  tableClassName,
  ...props
}: DataTableProps<T>) {
  if (isLoading) {
    return (
      <DataTableSkeleton
        rows={skeletonRows}
        cols={columns ? columns.length : skeletonCols}
        className={className}
      />
    );
  }

  const resolvedEmpty =
    typeof isEmpty === 'boolean' ? isEmpty : Array.isArray(data) ? data.length === 0 : false;

  const isDeclarative = Array.isArray(data) && Array.isArray(columns);

  return (
    <Card
      noAccentLine
      className={cn(
        'w-full max-w-full min-w-0 flex flex-col border border-admin-border bg-admin-bg-surface rounded-lg shadow-xs overflow-hidden',
        className
      )}
      {...props}
    >
      {resolvedEmpty && emptyState ? (
        <div className="p-6 sm:p-8 flex items-center justify-center">{emptyState}</div>
      ) : isDeclarative ? (
        <>
          {/* Desktop / Tablet Fixed Table (>= md) */}
          <div className="hidden md:block w-full min-w-0">
            <table className={cn('w-full table-fixed text-left text-sm', tableClassName)}>
              <thead className="bg-admin-bg-subtle text-admin-text-secondary border-b border-admin-border text-xs uppercase tracking-wider font-semibold">
                <tr>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      className={cn(
                        'px-3 py-2.5 font-semibold align-middle',
                        getAlignClass(col.align),
                        col.width,
                        getHideBelowClass(col.hideBelow),
                        col.headerClassName
                      )}
                    >
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-admin-border bg-admin-bg-surface">
                {data.map((row, index) => {
                  const key = keyExtractor ? keyExtractor(row, index) : String(index);
                  return (
                    <tr
                      key={key}
                      onClick={onRowClick ? () => onRowClick(row, index) : undefined}
                      className={cn(
                        'transition-colors duration-150',
                        onRowClick
                          ? 'hover:bg-admin-bg-hover cursor-pointer'
                          : 'hover:bg-admin-bg-subtle/60',
                        rowClassName ? rowClassName(row, index) : undefined
                      )}
                    >
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={cn(
                            'px-3 py-2.5 align-middle min-w-0',
                            getAlignClass(col.align),
                            getHideBelowClass(col.hideBelow),
                            col.cellClassName
                          )}
                        >
                          {col.cell(row, index)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards (< md) */}
          <div className="md:hidden divide-y divide-admin-border bg-admin-bg-surface min-w-0">
            {data.map((row, index) => {
              const key = keyExtractor ? keyExtractor(row, index) : String(index);
              if (renderMobileCard) {
                return (
                  <div
                    key={key}
                    onClick={onRowClick ? () => onRowClick(row, index) : undefined}
                    className={cn(
                      'p-3.5 transition-colors min-w-0',
                      onRowClick ? 'hover:bg-admin-bg-hover cursor-pointer' : '',
                      rowClassName ? rowClassName(row, index) : undefined
                    )}
                  >
                    {renderMobileCard(row, index)}
                  </div>
                );
              }

              return (
                <div
                  key={key}
                  onClick={onRowClick ? () => onRowClick(row, index) : undefined}
                  className={cn(
                    'p-3.5 space-y-2 min-w-0',
                    onRowClick ? 'hover:bg-admin-bg-hover cursor-pointer' : '',
                    rowClassName ? rowClassName(row, index) : undefined
                  )}
                >
                  {columns
                    .filter((col) => !col.hideOnMobile)
                    .map((col) => (
                      <div key={col.key} className="flex items-start justify-between gap-3 min-w-0">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-admin-text-muted shrink-0">
                          {col.mobileLabel ?? col.header}
                        </span>
                        <div className="min-w-0 text-right text-sm">{col.cell(row, index)}</div>
                      </div>
                    ))}
                </div>
              );
            })}
          </div>

          {footer}
        </>
      ) : (
        <div className="w-full min-w-0">
          <table className={cn('w-full table-fixed text-left text-sm', tableClassName)}>
            {children}
          </table>
          {footer}
        </div>
      )}
    </Card>
  );
}

export function TableHead({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn(
        'bg-admin-bg-subtle text-admin-text-secondary border-b border-admin-border text-xs uppercase tracking-wider font-semibold',
        className
      )}
      {...props}
    >
      {children}
    </thead>
  );
}

export function TableBody({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody className={cn('divide-y divide-admin-border bg-admin-bg-surface', className)} {...props}>
      {children}
    </tbody>
  );
}

export const TableRow = React.memo(function TableRow({
  children,
  className,
  isClickable = false,
  ...props
}: React.HTMLAttributes<HTMLTableRowElement> & { isClickable?: boolean }) {
  return (
    <tr
      className={cn(
        'transition-colors duration-150',
        isClickable ? 'hover:bg-admin-bg-hover cursor-pointer' : 'hover:bg-admin-bg-subtle/60',
        className
      )}
      {...props}
    >
      {children}
    </tr>
  );
});

export const TableHeaderCell = React.memo(function TableHeaderCell({
  children,
  className,
  align = 'left',
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement> & { align?: 'left' | 'center' | 'right' }) {
  return (
    <th
      scope="col"
      className={cn('px-3 py-2.5 font-semibold align-middle', getAlignClass(align), className)}
      {...props}
    >
      {children}
    </th>
  );
});

export const TableCell = React.memo(function TableCell({
  children,
  className,
  align = 'left',
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement> & { align?: 'left' | 'center' | 'right' }) {
  return (
    <td
      className={cn('px-3 py-2.5 align-middle min-w-0', getAlignClass(align), className)}
      {...props}
    >
      {children}
    </td>
  );
});
