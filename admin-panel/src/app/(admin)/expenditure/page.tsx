'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { getISTMonthRangeUTC, sanitizeSearchTerm, useDebounceValue } from '@repairshop/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Payment, PaymentType } from '@/types/salary';
import ExpenditureForm from '@/components/expenditure/ExpenditureForm';
import ExpenditureTable from '@/components/expenditure/ExpenditureTable';
import ExpenditureSummaryCards from '@/components/expenditure/ExpenditureSummaryCards';
import { getCurrentMonth } from '@/utils/formatDate';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchFilterBar } from '@/components/common/SearchFilterBar';
import { Input } from '@/components/common/Input';
import { Select } from '@/components/common/Select';
import { DataTableSkeleton } from '@/components/common/Skeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/common/Button';
import { useToast } from '@/components/common/ToastProvider';
import { Lock, Download } from 'lucide-react';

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
    let query = supabase
      .from('payments')
      .select('*')
      .in('type', ['materials_purchase', 'daily_expenditure', 'office_development', 'staff_salary'])
      .gte('created_at', monthRange.startUtcIso)
      .lt('created_at', monthRange.endExclusiveUtcIso)
      .order('created_at', { ascending: false });

    if (typeFilter !== 'all') {
      query = query.eq('type', typeFilter);
    }

    try {
      const { data, error } = await query;
      if (reqId !== requestSeqRef.current) return;
      if (error) {
        showToast('Failed to fetch expenditure records', 'error');
      } else {
        setPayments(data || []);
      }
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [month, typeFilter, refreshKey, showToast]);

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
  const filtered = searchLower
    ? payments.filter(p => {
        const typeLabel = EXPENDITURE_TYPES.find(t => t.value === p.type)?.label.toLowerCase() || '';
        return (
          (p.description || '').toLowerCase().includes(searchLower) ||
          typeLabel.includes(searchLower) ||
          String(p.amount).includes(searchLower)
        );
      })
    : payments;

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
        Date: new Date(p.created_at).toLocaleDateString(),
        Type: p.type,
        Description: p.description || '',
        Amount: p.amount
      }));

      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Expenditures");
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
          <Button onClick={handleExportXLSX} isLoading={exporting} variant="outline" size="sm" leftIcon={<Download size={14} />}>
            Export XLSX
          </Button>
        }
      />

      <ExpenditureSummaryCards payments={payments} />

      {profile && (
        <ExpenditureForm
          currentAdminId={profile.id}
          onSuccess={() => setRefreshKey(k => k + 1)}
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
        <div className="w-full sm:w-40 min-w-0">
          <Input 
            type="month" 
            value={month} 
            onChange={e => setMonth(e.target.value)} 
            className="h-10 text-sm"
            aria-label="Filter Month"
          />
        </div>
        <div className="w-full sm:w-48 min-w-0">
          <Select 
            value={typeFilter} 
            onChange={e => setTypeFilter(e.target.value as PaymentType | 'all')}
            className="h-10 text-sm"
            aria-label="Filter by Type"
          >
            {EXPENDITURE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </div>
      </SearchFilterBar>

      <div className="w-full min-w-0">
        <ExpenditureTable payments={filtered} isLoading={loading} />
      </div>
    </div>
  );
}
