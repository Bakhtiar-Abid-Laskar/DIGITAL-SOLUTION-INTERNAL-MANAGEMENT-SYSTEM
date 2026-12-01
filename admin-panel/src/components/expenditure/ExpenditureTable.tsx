'use client';

import { Payment, PaymentType } from '@/types/salary';
import { formatCurrency } from '@repairshop/shared';
import { formatDate } from '@/utils/formatDate';
import { DataTable, DataTableColumn } from '@/components/common/DataTable';
import { EmptyState } from '@/components/common/EmptyState';
import { Receipt } from 'lucide-react';

const TYPE_LABELS: Record<PaymentType, string> = {
  advance_salary: 'Advance Salary',
  materials_purchase: 'Materials Purchase',
  daily_expenditure: 'Daily Expenditure',
  office_development: 'Office Development',
  staff_salary: 'Staff Salary',
};

const TYPE_BADGE_CLASSES: Record<string, string> = {
  advance_salary: 'bg-admin-accent-dim text-admin-accent border-admin-accent/20',
  materials_purchase: 'bg-admin-progress-bg text-admin-progress-fg border-admin-progress-fg/20',
  daily_expenditure: 'bg-admin-urgent-bg text-admin-urgent-fg border-admin-urgent-fg/20',
  office_development: 'bg-admin-accent-dim text-admin-accent border-admin-accent/20',
  staff_salary: 'bg-admin-success-bg text-admin-success-fg border-admin-success-fg/20',
};

interface Props {
  payments: Payment[];
  isLoading?: boolean;
}

const columns: DataTableColumn<Payment>[] = [
  {
    key: 'date',
    header: 'Date',
    width: 'w-[16%]',
    cell: (p) => (
      <span className="text-xs text-admin-text-muted font-medium block truncate">
        {formatDate(p.created_at)}
      </span>
    ),
  },
  {
    key: 'type',
    header: 'Type',
    width: 'w-[22%]',
    cell: (p) => (
      <span
        className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold border ${
          TYPE_BADGE_CLASSES[p.type] || 'bg-admin-bg-subtle text-admin-text-secondary border-admin-border'
        }`}
      >
        {TYPE_LABELS[p.type] || p.type}
      </span>
    ),
  },
  {
    key: 'amount',
    header: 'Amount',
    width: 'w-[18%]',
    align: 'right',
    cell: (p) => (
      <span className="font-bold text-admin-text-primary">{formatCurrency(p.amount)}</span>
    ),
  },
  {
    key: 'description',
    header: 'Description',
    width: 'w-[44%]',
    cell: (p) => (
      <span className="text-admin-text-secondary block truncate" title={p.description || undefined}>
        {p.description || '-'}
      </span>
    ),
  },
];

export default function ExpenditureTable({ payments, isLoading }: Props) {
  return (
    <DataTable<Payment>
      data={payments}
      columns={columns}
      keyExtractor={(p) => p.id}
      isLoading={isLoading}
      skeletonRows={5}
      skeletonCols={4}
      emptyState={
        <EmptyState
          icon={<Receipt size={40} className="text-admin-text-muted" />}
          heading="No expenditure records found"
          subtext="No expenses recorded for the selected month and filter."
          asCard={false}
        />
      }
      renderMobileCard={(p) => (
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <span
              className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold border ${
                TYPE_BADGE_CLASSES[p.type] || 'bg-admin-bg-subtle text-admin-text-secondary border-admin-border'
              }`}
            >
              {TYPE_LABELS[p.type] || p.type}
            </span>
            <span className="font-bold text-sm text-admin-text-primary shrink-0">
              {formatCurrency(p.amount)}
            </span>
          </div>
          <p className="text-xs text-admin-text-secondary break-words">{p.description || '-'}</p>
          <p className="text-[11px] text-admin-text-muted">{formatDate(p.created_at)}</p>
        </div>
      )}
    />
  );
}
