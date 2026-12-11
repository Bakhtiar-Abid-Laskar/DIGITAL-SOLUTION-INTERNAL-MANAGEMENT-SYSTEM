'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  formatMonthLabel,
  getISTMonthRangeUTC,
  sanitizeSearchTerm,
  sanitizeSpreadsheetCell,
  useDebounceValue,
} from '@repairshop/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Payment, PaymentType } from '@/types/salary';
import ExpenditureForm from '@/components/expenditure/ExpenditureForm';
import ExpenditureTable, { TYPE_LABELS } from '@/components/expenditure/ExpenditureTable';
import ExpenditureSummaryCards from '@/components/expenditure/ExpenditureSummaryCards';
import { formatDate, getCurrentMonth } from '@/utils/formatDate';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchFilterBar, FILTER_FIELD_CLASSES } from '@/components/common/SearchFilterBar';
import { Input } from '@/components/common/Input';
import { Select } from '@/components/common/Select';
import { DataTableSkeleton } from '@/components/common/Skeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/common/Button';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/components/common/ToastProvider';
import { Lock, Download, Plus } from 'lucide-react';

const EXPENDITURE_TYPES: Array<{ value: PaymentType | 'all'; label: string }> = [
  { value: 'all', label: 'All Types' },
  { value: 'materials_purchase', label: 'Materials Purchase' },
  { value: 'daily_expenditure', label: 'Daily Expenditure' },
  { value: 'office_development', label: 'Office Development' },
  { value: 'staff_salary', label: 'Staff Salary' },
];

export default function ExpenditurePage() {
  const { role, profile, isLoading } = useAuth();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(false);
  const [month, setMonth] = useState(getCurrentMonth);
  const [typeFilter, setTypeFilter] = useState<PaymentType | 'all'>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounceValue(search, 300);
  const [refreshKey, setRefreshKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [deletingPayment, setDeletingPayment] = useState<Payment | null>(null);
  const requestSeqRef = useRef(0);
  const { showToast } = useToast();

  const fetchPayments = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    const monthRange = getISTMonthRangeUTC(month);
    if (!monthRange.isValid || !monthRange.startUtcIso || !monthRange.endExclusiveUtcIso) {
      setPayments([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const query = supabase
      .from('payments')
      .select('*')
      .in('type', ['materials_purchase', 'daily_expenditure', 'office_development', 'staff_salary'])
      .gte('created_at', monthRange.startUtcIso)
      .lt('created_at', monthRange.endExclusiveUtcIso)
      .order('created_at', { ascending: false });

    try {
      const { data, error } = await query;
      if (reqId !== requestSeqRef.current) return;
      if (error) {
        showToast(error.message || 'Failed to fetch expenditure records', 'error');
      } else {
        setPayments(data || []);
      }
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [month, refreshKey, showToast]);

  useEffect(() => {
    if (role === 'admin') fetchPayments();
  }, [role, fetchPayments]);

  if (isLoading) return <DataTableSkeleton rows={6} cols={4} />;

  if (role !== 'admin') {
    return (
      <div className="h-full flex items-center justify-center">
        <EmptyState 
          icon={<Lock className="w-12 h-12 text-admin-urgent-fg" />}
          heading="Access Denied"
          subtext="Expenditure management is restricted to administrators only."
        />
      </div>
    );
  }

  const searchLower = sanitizeSearchTerm(debouncedSearch).toLowerCase();
  const filtered = payments.filter((p) => {
    if (typeFilter !== 'all' && p.type !== typeFilter) return false;
    if (!searchLower) return true;
    const typeLabel = (TYPE_LABELS[p.type] || p.type).toLowerCase();
    return (
      (p.description || '').toLowerCase().includes(searchLower) ||
      typeLabel.includes(searchLower) ||
      String(p.amount).includes(searchLower)
    );
  });

  const handleConfirmDelete = async () => {
    if (!deletingPayment) return;
    const target = deletingPayment;
    setDeletingPayment(null);
    const { error } = await supabase
      .from('payments')
      .delete()
      .eq('id', target.id)
      .is('source_id', null);

    if (error) {
      showToast(error.message || 'Failed to delete expenditure record', 'error');
      return;
    }
    showToast('Expenditure deleted successfully', 'success');
    setRefreshKey((k) => k + 1);
  };

  const handleExportXLSX = async () => {
    setExporting(true);
    if (filtered.length === 0) {
      showToast('No records to export', 'info');
      setExporting(false);
      return;
    }

    try {
      const XLSX = await import('xlsx');
      const data = filtered.map(p => ({
        Date: formatDate(p.created_at),
        Type: TYPE_LABELS[p.type] || p.type,
        Description: sanitizeSpreadsheetCell(p.description || ''),
        Amount: Math.round(Number(p.amount || 0) * 100) / 100,
      }));

      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Expenditures');
      XLSX.writeFile(wb, `expenditure-${month}.xlsx`);
    } catch (e) {
      console.error(e);
      showToast('Export failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6 h-full flex flex-col">
      <PageHeader 
        title="Expenditure Tracking" 
        description="Record and monitor all business expenses for the selected month."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {profile && (
              <Button
                type="button"
                onClick={() => {
                  setEditingPayment(null);
                  setIsModalOpen(true);
                }}
                variant="primary"
                size="sm"
                leftIcon={<Plus size={14} />}
              >
                Add Expenditure
              </Button>
            )}
            <Button type="button" onClick={handleExportXLSX} isLoading={exporting} variant="outline" size="sm" leftIcon={<Download size={14} />}>
              Export XLSX
            </Button>
          </div>
        }
      />

      <ExpenditureSummaryCards payments={payments} />

      {profile && isModalOpen && (
        <ExpenditureForm
          key={editingPayment?.id ?? 'new'}
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingPayment(null);
          }}
          currentAdminId={profile.id}
          initialPayment={editingPayment}
          onSuccess={(savedMonth) => {
            if (savedMonth && savedMonth !== month) {
              showToast(
                `Expenditure ${editingPayment ? 'updated' : 'recorded'} for ${formatMonthLabel(savedMonth)}. Select that month to view it.`,
                'success'
              );
            } else {
              showToast(
                editingPayment ? 'Expenditure updated successfully!' : 'Expenditure recorded successfully!',
                'success'
              );
            }
            setRefreshKey((k) => k + 1);
          }}
        />
      )}

      {/* Search & Filters */}
      <SearchFilterBar
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search expense description..."
        showClearButton={Boolean(search || typeFilter !== 'all')}
        onClearFilters={() => {
          setSearch('');
          setTypeFilter('all');
        }}
      >
        <div className={FILTER_FIELD_CLASSES.month}>
          <Input 
            type="month" 
            value={month} 
            onChange={e => setMonth(e.target.value)} 
            className="h-11 sm:h-10 w-full text-sm"
            aria-label="Filter Month"
          />
        </div>
        <div className={FILTER_FIELD_CLASSES.select}>
          <Select 
            value={typeFilter} 
            onChange={e => setTypeFilter(e.target.value as PaymentType | 'all')}
            className="h-11 sm:h-10 w-full text-sm"
            aria-label="Filter by Type"
          >
            {EXPENDITURE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </div>
      </SearchFilterBar>

      <div className="w-full min-w-0">
        <ExpenditureTable
          payments={filtered}
          isLoading={loading}
          onEdit={(payment) => {
            setEditingPayment(payment);
            setIsModalOpen(true);
          }}
          onDelete={(payment) => setDeletingPayment(payment)}
        />
      </div>

      {deletingPayment && (
        <ConfirmationModal
          title="Delete Expenditure"
          message={`Delete this ${TYPE_LABELS[deletingPayment.type] || deletingPayment.type} entry (${deletingPayment.description || 'no description'})? This action cannot be undone.`}
          confirmText="Delete"
          isDestructive={true}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeletingPayment(null)}
        />
      )}
    </div>
  );
}
