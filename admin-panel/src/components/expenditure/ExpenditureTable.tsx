'use client';

import { Payment, PaymentType } from '@/types/salary';
import { formatCurrency } from '@repairshop/shared';
import { formatDate } from '@/utils/formatDate';
import { DataTable, DataTableColumn } from '@/components/common/DataTable';
import { EmptyState } from '@/components/common/EmptyState';
import { Edit2, Lock, Receipt, Trash2 } from 'lucide-react';

export const TYPE_LABELS: Record<PaymentType, string> = {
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
  staff_salary: 'bg-admin-completed-bg text-admin-completed-fg border-admin-completed-fg/20',
};

interface Props {
  payments: Payment[];
  isLoading?: boolean;
  onEdit?: (payment: Payment) => void;
  onDelete?: (payment: Payment) => void;
}

const isManualExpenditure = (p: Payment) => !p.source_type && !p.source_id;

export default function ExpenditureTable({ payments, isLoading, onEdit, onDelete }: Props) {
  const columns: DataTableColumn<Payment>[] = [
    {
      key: 'date',
      header: 'Date',
      width: 'w-[15%]',
      cell: (p) => (
        <span className="text-xs text-admin-text-muted font-medium block truncate">
          {formatDate(p.created_at)}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      width: 'w-[20%]',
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
      width: 'w-[16%]',
      align: 'right',
      cell: (p) => (
        <span className="font-bold text-admin-text-primary tabular-nums">{formatCurrency(p.amount)}</span>
      ),
    },
    {
      key: 'description',
      header: 'Description',
      width: 'w-[37%]',
      cell: (p) => (
        <span className="text-admin-text-secondary block truncate" title={p.description || undefined}>
          {p.description || '-'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      width: 'w-[12%]',
      align: 'right',
      cell: (p) => {
        if (!isManualExpenditure(p)) {
          return (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-medium text-admin-text-muted"
              title="Linked to purchase or salary record"
            >
              <Lock size={12} aria-hidden="true" />
              <span>Linked</span>
            </span>
          );
        }

        return (
          <div className="flex items-center justify-end gap-1">
            {onEdit && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(p);
                }}
                className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-accent-text hover:bg-admin-bg-subtle rounded-md transition-colors inline-flex items-center justify-center cursor-pointer"
                title="Edit Expenditure"
                aria-label="Edit Expenditure"
              >
                <Edit2 size={15} />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(p);
                }}
                className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-urgent-fg hover:bg-admin-urgent-bg/40 rounded-md transition-colors inline-flex items-center justify-center cursor-pointer"
                title="Delete Expenditure"
                aria-label="Delete Expenditure"
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <DataTable<Payment>
      data={payments}
      columns={columns}
      keyExtractor={(p) => p.id}
      isLoading={isLoading}
      skeletonRows={5}
      skeletonCols={5}
      emptyState={
        <EmptyState
          icon={<Receipt size={40} className="text-admin-text-muted" />}
          heading="No expenditure records found"
          subtext="No expenses recorded for the selected month and filter."
          asCard={false}
        />
      }
      renderMobileCard={(p) => (
        <div className="space-y-2 min-w-0">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <span
              className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold border ${
                TYPE_BADGE_CLASSES[p.type] || 'bg-admin-bg-subtle text-admin-text-secondary border-admin-border'
              }`}
            >
              {TYPE_LABELS[p.type] || p.type}
            </span>
            <span className="font-bold text-sm text-admin-text-primary shrink-0 tabular-nums">
              {formatCurrency(p.amount)}
            </span>
          </div>
          <p className="text-xs text-admin-text-secondary break-words">{p.description || '-'}</p>
          <div className="flex items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-admin-text-muted">{formatDate(p.created_at)}</p>
            {isManualExpenditure(p) ? (
              <div className="flex items-center gap-1">
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(p)}
                    className="min-h-[44px] min-w-[44px] rounded-md text-admin-text-secondary hover:bg-admin-bg-subtle inline-flex items-center justify-center cursor-pointer"
                    aria-label="Edit Expenditure"
                  >
                    <Edit2 size={16} />
                  </button>
                )}
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(p)}
                    className="min-h-[44px] min-w-[44px] rounded-md text-admin-urgent-fg hover:bg-admin-urgent-bg/40 inline-flex items-center justify-center cursor-pointer"
                    aria-label="Delete Expenditure"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-admin-text-muted">
                <Lock size={11} aria-hidden="true" />
                <span>Linked</span>
              </span>
            )}
          </div>
        </div>
      )}
    />
  );
}
