"use client";

import React, { Suspense, useEffect, useState, useMemo, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  Users, 
  Search, 
  RefreshCw, 
  Download, 
  Briefcase, 
  ShoppingBag, 
  Phone, 
  Mail, 
  MapPin, 
  FileText, 
  Edit3, 
  Eye, 
  X, 
  Check, 
  Clock, 
  History, 
  ArrowRight,
  UserCheck,
  Printer,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Customer, CustomerAuditLog, Job, formatCurrency, formatInvoiceCode, normalizeInvoiceStatus, useDebounceValue } from '@repairshop/shared';
import { openInvoicePrint } from '@/lib/invoiceClient';
import { PrintProgressModal, PrintProgressState } from '@/components/common/PrintProgressModal';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { Card } from '@/components/common/Card';
import { SearchFilterBar } from '@/components/common/SearchFilterBar';
import { Pagination } from '@/components/common/Pagination';
import { DataTable, DataTableColumn } from '@/components/common/DataTable';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { Textarea } from '@/components/common/Textarea';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { useToast } from '@/components/common/ToastProvider';
import { formatDate } from '@/utils/formatDate';
import dynamic from 'next/dynamic';

const CustomerLedgerTab = dynamic(
  () => import('@/components/customers/CustomerLedgerTab').then((mod) => mod.CustomerLedgerTab),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 w-full animate-pulse rounded-xl bg-admin-bg-subtle flex items-center justify-center text-sm text-admin-text-muted">
        Loading customer financial ledger...
      </div>
    ),
  }
);

interface CustomerDetailState {
  customer: Customer;
  jobs: any[];
  sales: any[];
  invoices: any[];
  auditLogs: CustomerAuditLog[];
  loadingDetails: boolean;
}

function CustomersDirectoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  // Global directory counts (for top stat cards)
  const { data: globalStats = null, refetch: refetchGlobalStats } = useQuery<{ totalCustomers: number; totalJobs: number; totalSales: number } | null>({
    queryKey: ['customer-global-stats'],
    queryFn: async () => {
      const [custRes, jobRes, saleRes] = await Promise.all([
        supabase.from('customers').select('*', { count: 'exact', head: true }),
        supabase.from('jobs').select('*', { count: 'exact', head: true }),
        supabase.from('invoices').select('*', { count: 'exact', head: true }),
      ]);
      return {
        totalCustomers: custRes.count ?? 0,
        totalJobs: jobRes.count ?? 0,
        totalSales: saleRes.count ?? 0,
      };
    },
    staleTime: 5 * 60 * 1000,
  });

  // TanStack Query for Paginated Customers Directory with Server-Side Search RPC
  const {
    data: queryResult = { customers: [] as Customer[], totalCount: 0 },
    isLoading: loading,
    error: queryError,
    refetch: refetchCustomers,
  } = useQuery<{ customers: Customer[]; totalCount: number }>({
    queryKey: ['customers', debouncedSearchQuery.trim(), currentPage],
    queryFn: async () => {
      const q = debouncedSearchQuery.trim();
      const offset = (currentPage - 1) * pageSize;

      const [listRes, countRes] = await Promise.all([
        supabase.rpc('search_customers_v2', {
          p_query: q,
          p_limit: pageSize,
          p_offset: offset,
          p_sort: 'name_asc',
        }),
        supabase.rpc('count_customers_v2', {
          p_query: q,
        }),
      ]);

      if (listRes.error) throw listRes.error;
      if (countRes.error) throw countRes.error;

      return {
        customers: (listRes.data || []) as Customer[],
        totalCount: Number(countRes.data || 0),
      };
    },
    staleTime: 60 * 1000,
  });

  const customers = queryResult.customers;
  const totalCount = queryResult.totalCount;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const error = queryError ? (queryError as Error).message || 'Failed to load customers directory.' : null;

  // Real-time cache invalidation on customer table changes
  useEffect(() => {
    const channel = supabase
      .channel('admin-customers-channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customers' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['customers'] });
          queryClient.invalidateQueries({ queryKey: ['customer-global-stats'] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  // Selected Customer Modal / Drawer
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerDetailState | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Partial<Customer>>({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'ledger' | 'invoices' | 'jobs' | 'sales' | 'audit'>('overview');
  const [printState, setPrintState] = useState<PrintProgressState | null>(null);

  const loadCustomerDetails = useCallback(async (
    cust: Customer,
    initialTab: 'overview' | 'ledger' | 'invoices' | 'jobs' | 'sales' | 'audit' = 'overview'
  ) => {
    setSelectedCustomer({
      customer: cust,
      jobs: [],
      sales: [],
      invoices: [],
      auditLogs: [],
      loadingDetails: true,
    });
    setEditForm({ ...cust });
    setIsEditing(false);
    setActiveTab(initialTab);

    try {
      const [jobsRes, salesRes, invoicesRes, auditRes] = await Promise.all([
        supabase
          .from('jobs')
          .select('id, job_code, status, priority, device_type_id, reported_issue, created_at')
          .eq('customer_id', cust.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('sales')
          .select('id, sale_code, invoice_number, grand_total, status, payment_mode, created_at')
          .eq('customer_id', cust.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('invoices')
          .select('id, invoice_code, job_id, jobs(job_code), status, grand_total, amount_paid, created_at')
          .eq('customer_id', cust.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('customer_audit_log')
          .select('*')
          .eq('customer_id', cust.id)
          .order('created_at', { ascending: false }),
      ]);

      setSelectedCustomer({
        customer: cust,
        jobs: jobsRes.data || [],
        sales: salesRes.data || [],
        invoices: invoicesRes.data || [],
        auditLogs: (auditRes.data || []) as CustomerAuditLog[],
        loadingDetails: false,
      });
    } catch (err) {
      console.error('Error loading customer history:', err);
      setSelectedCustomer((prev) => (prev ? { ...prev, loadingDetails: false } : null));
    }
  }, []);

  useEffect(() => {
    const incomingCustomerId = searchParams.get('customerId');
    const incomingTab = searchParams.get('tab');
    const incomingSearch = searchParams.get('search');

    if (!incomingCustomerId && !incomingSearch && !incomingTab) return;

    const targetTab: 'overview' | 'ledger' | 'invoices' | 'jobs' | 'sales' | 'audit' =
      incomingTab === 'ledger' ? 'ledger' : incomingTab === 'invoices' ? 'invoices' : 'overview';

    if (incomingCustomerId) {
      let active = true;
      (async () => {
        const { data: custRow } = await supabase
          .from('customers')
          .select('*')
          .eq('id', incomingCustomerId)
          .maybeSingle();
        if (!active) return;
        if (custRow) {
          await loadCustomerDetails(custRow as Customer, targetTab);
        } else if (incomingSearch) {
          setSearchQuery(incomingSearch);
          setCurrentPage(1);
        }
        router.replace('/customers', { scroll: false });
      })();
      return () => {
        active = false;
      };
    }

    if (incomingSearch) {
      setSearchQuery(incomingSearch);
      setCurrentPage(1);
    }
    router.replace('/customers', { scroll: false });
  }, [searchParams, loadCustomerDetails, router]);

  const handleSaveProfile = async () => {
    if (!selectedCustomer || !editForm.name?.trim()) {
      showToast('Customer name is required.', 'error');
      return;
    }

    setSavingEdit(true);
    try {
      const { data, error } = await supabase.rpc('update_customer_profile', {
        p_customer_id: selectedCustomer.customer.id,
        p_name: editForm.name.trim(),
        p_phone: editForm.phone?.trim() || null,
        p_email: editForm.email?.trim() || null,
        p_gstin: editForm.gstin?.trim() || null,
        p_address: editForm.address?.trim() || null,
      });

      if (error) throw error;

      showToast('Customer profile updated successfully!', 'success');
      const updatedCust = data as Customer;
      setSelectedCustomer((prev) => (prev ? { ...prev, customer: updatedCust } : null));
      setIsEditing(false);
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['customer-global-stats'] });
    } catch (err: any) {
      showToast(err.message || 'Failed to update customer profile.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const summary = useMemo(() => {
    const isSearching = searchQuery.trim().length > 0;
    if (isSearching) {
      return {
        totalCusts: totalCount,
        totalCustsDetail: `Matching search results (${totalCount} total)`,
        totalJobs: customers.reduce((sum, c) => sum + Number(c.total_jobs || 0), 0),
        totalJobsDetail: 'Jobs for matching clients on page',
        totalSales: customers.reduce((sum, c) => sum + Number(c.total_sales || 0), 0),
        totalSalesDetail: 'Sales for matching clients on page',
      };
    }
    return {
      totalCusts: globalStats?.totalCustomers ?? totalCount,
      totalCustsDetail: 'Registered clients in directory',
      totalJobs: globalStats?.totalJobs ?? customers.reduce((sum, c) => sum + Number(c.total_jobs || 0), 0),
      totalJobsDetail: 'Associated service jobs',
      totalSales: globalStats?.totalSales ?? customers.reduce((sum, c) => sum + Number(c.total_sales || 0), 0),
      totalSalesDetail: 'Completed product retail transactions',
    };
  }, [customers, totalCount, searchQuery, globalStats]);

  const customerColumns: DataTableColumn<Customer>[] = [
    {
      key: 'name',
      header: 'Customer',
      width: 'w-[28%]',
      cell: (cust) => (
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-full bg-admin-accent/10 border border-admin-accent/20 text-admin-accent flex items-center justify-center font-bold text-xs shrink-0">
            {cust.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-admin-text-primary truncate" title={cust.name}>
              {cust.name}
            </div>
            <div className="font-mono text-xs text-admin-text-muted truncate">
              {cust.phone || '—'}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Email',
      width: 'w-[20%]',
      hideBelow: 'lg',
      cell: (cust) =>
        cust.email ? (
          <span className="truncate block text-admin-text-secondary text-xs" title={cust.email}>
            {cust.email}
          </span>
        ) : (
          <span className="text-admin-text-muted text-xs">—</span>
        ),
    },
    {
      key: 'gstin',
      header: 'GSTIN',
      width: 'w-[14%]',
      hideBelow: 'xl',
      cell: (cust) => (
        <span className="font-mono text-xs font-semibold text-admin-text-primary truncate block" title={cust.gstin || undefined}>
          {cust.gstin || <span className="text-admin-text-muted font-normal">—</span>}
        </span>
      ),
    },
    {
      key: 'address',
      header: 'Address',
      width: 'w-[16%]',
      hideBelow: 'xl',
      cell: (cust) => (
        <span className="text-admin-text-secondary text-xs truncate block" title={cust.address || undefined}>
          {cust.address || <span className="text-admin-text-muted">—</span>}
        </span>
      ),
    },
    {
      key: 'activity',
      header: 'Activity',
      width: 'w-[13%]',
      align: 'center',
      cell: (cust) => (
        <div className="flex flex-wrap items-center justify-center gap-1">
          {Number(cust.total_jobs || 0) > 0 && (
            <Badge variant="accent" className="text-xs">
              {cust.total_jobs} {Number(cust.total_jobs) === 1 ? 'Job' : 'Jobs'}
            </Badge>
          )}
          {Number(cust.total_sales || 0) > 0 && (
            <Badge variant="success" className="text-xs">
              {cust.total_sales} {Number(cust.total_sales) === 1 ? 'Sale' : 'Sales'}
            </Badge>
          )}
          {Number(cust.total_jobs || 0) === 0 && Number(cust.total_sales || 0) === 0 && (
            <span className="text-xs text-admin-text-muted font-normal">New</span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      width: 'w-[9%]',
      align: 'right',
      cell: (cust) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            loadCustomerDetails(cust);
          }}
          className="h-8 px-2 text-xs text-admin-accent hover:bg-admin-accent-dim"
          leftIcon={<Eye size={13} />}
        >
          View
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      <PageHeader
        title="Customers Directory"
        description="Central registry of customer contact information, GST numbers, addresses, and service histories."
        actions={
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw size={14} />}
              onClick={() => {
                refetchCustomers();
                refetchGlobalStats();
              }}
              isLoading={loading}
            >
              Refresh
            </Button>
          </div>
        }
      />

      {/* Top Stat Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          title={searchQuery.trim() ? "Matching Clients" : "Total Customers"}
          value={summary.totalCusts}
          detail={summary.totalCustsDetail}
          icon={<Users size={18} />}
          tone="info"
        />
        <StatCard
          title="Linked Repair Jobs"
          value={summary.totalJobs}
          detail={summary.totalJobsDetail}
          icon={<Briefcase size={18} />}
          tone="warning"
        />
        <StatCard
          title="Linked Counter Sales"
          value={summary.totalSales}
          detail={summary.totalSalesDetail}
          icon={<ShoppingBag size={18} />}
          tone="success"
        />
      </div>

      {/* Search Bar */}
      <SearchFilterBar
        searchQuery={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setCurrentPage(1);
        }}
        searchPlaceholder="Search customers by name, phone, email, GSTIN, or address..."
        showClearButton={Boolean(searchQuery)}
        onClearFilters={() => {
          setSearchQuery('');
          setCurrentPage(1);
        }}
      />

      {/* Main Customers Table Card */}
      {error ? (
        <ErrorState message={error} onRetry={() => { refetchCustomers(); }} />
      ) : (
        <DataTable
          data={customers}
          columns={customerColumns}
          keyExtractor={(cust) => cust.id}
          onRowClick={(cust) => loadCustomerDetails(cust)}
          isLoading={loading && customers.length === 0}
          skeletonRows={6}
          skeletonCols={5}
          emptyState={
            <EmptyState
              icon={<Users size={40} className="text-admin-text-muted" />}
              heading="No customers found"
              subtext={
                searchQuery
                  ? `No customer matches "${searchQuery}". Try searching with a different name, phone number, email, or address.`
                  : "New customers will automatically populate here whenever a Job or Sale is created."
              }
              asCard={false}
              action={
                searchQuery ? (
                  <Button variant="outline" size="sm" onClick={() => setSearchQuery('')}>
                    Clear Search
                  </Button>
                ) : undefined
              }
            />
          }
          renderMobileCard={(cust) => (
            <div className="space-y-2 min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-admin-accent/10 border border-admin-accent/20 text-admin-accent flex items-center justify-center font-bold text-xs shrink-0">
                    {cust.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-admin-text-primary truncate">{cust.name}</p>
                    <p className="text-xs font-mono text-admin-text-muted truncate">{cust.phone || '—'}</p>
                    {cust.email && <p className="text-xs text-admin-text-muted truncate">{cust.email}</p>}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    loadCustomerDetails(cust);
                  }}
                  className="h-8 px-2 text-xs text-admin-accent shrink-0"
                  leftIcon={<Eye size={13} />}
                >
                  View
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {Number(cust.total_jobs || 0) > 0 && (
                  <Badge variant="accent" className="text-xs">
                    {cust.total_jobs} {Number(cust.total_jobs) === 1 ? 'Job' : 'Jobs'}
                  </Badge>
                )}
                {Number(cust.total_sales || 0) > 0 && (
                  <Badge variant="success" className="text-xs">
                    {cust.total_sales} {Number(cust.total_sales) === 1 ? 'Sale' : 'Sales'}
                  </Badge>
                )}
                {cust.gstin && <span className="text-[11px] font-mono text-admin-text-muted">GST: {cust.gstin}</span>}
              </div>
            </div>
          )}
          footer={
            customers.length > 0 ? (
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={totalCount}
                pageSize={pageSize}
                onPageChange={(page) => setCurrentPage(page)}
                disabled={loading}
              />
            ) : undefined
          }
        />
      )}

      {/* Customer Details & History Modal */}
      {selectedCustomer && (
        <Modal
          isOpen={!!selectedCustomer}
          onClose={() => setSelectedCustomer(null)}
          size="4xl"
          closeOnOutsideClick={false}
          title={
            <div className="flex flex-wrap items-center justify-between gap-2 w-full pr-8 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-admin-accent/10 border border-admin-accent/20 flex items-center justify-center text-admin-accent font-bold text-base shrink-0">
                  {selectedCustomer.customer.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-admin-text-primary leading-tight truncate">
                    {selectedCustomer.customer.name}
                  </h3>
                  <p className="text-xs text-admin-text-muted truncate">
                    Customer ID: {selectedCustomer.customer.id.slice(0, 8)} · Created {formatDate(selectedCustomer.customer.created_at)}
                  </p>
                </div>
              </div>

              {!isEditing && (
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Edit3 size={14} />}
                  onClick={() => setIsEditing(true)}
                  className="shrink-0 ml-3"
                >
                  Edit Profile
                </Button>
              )}
            </div>
          }
          footer={
            isEditing ? (
              <div className="flex items-center justify-end gap-2 w-full">
                <Button variant="ghost" size="sm" onClick={() => setIsEditing(false)} disabled={savingEdit}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSaveProfile}
                  isLoading={savingEdit}
                  leftIcon={<Check size={14} />}
                >
                  Save Profile Changes
                </Button>
              </div>
            ) : undefined
          }
        >
          <div className="space-y-6">
            {/* Tabs */}
            <div className="flex items-center gap-2 border-b border-admin-border pb-1 overflow-x-auto">
              <button
                onClick={() => setActiveTab('overview')}
                className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'overview'
                    ? 'border-admin-accent text-admin-accent'
                    : 'border-transparent text-admin-text-muted hover:text-admin-text-primary'
                }`}
              >
                Overview & Profile
              </button>
              <button
                onClick={() => setActiveTab('ledger')}
                className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'ledger'
                    ? 'border-admin-accent text-admin-accent'
                    : 'border-transparent text-admin-text-muted hover:text-admin-text-primary'
                }`}
              >
                <span>Financial Ledger</span>
              </button>
              <button
                onClick={() => setActiveTab('invoices')}
                className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'invoices'
                    ? 'border-admin-accent text-admin-accent'
                    : 'border-transparent text-admin-text-muted hover:text-admin-text-primary'
                }`}
              >
                Invoices ({selectedCustomer.invoices.length})
              </button>
              <button
                onClick={() => setActiveTab('jobs')}
                className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'jobs'
                    ? 'border-admin-accent text-admin-accent'
                    : 'border-transparent text-admin-text-muted hover:text-admin-text-primary'
                }`}
              >
                Linked Jobs ({selectedCustomer.jobs.length})
              </button>
              <button
                onClick={() => setActiveTab('sales')}
                className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'sales'
                    ? 'border-admin-accent text-admin-accent'
                    : 'border-transparent text-admin-text-muted hover:text-admin-text-primary'
                }`}
              >
                Counter Sales ({selectedCustomer.sales.length})
              </button>
              <button
                onClick={() => setActiveTab('audit')}
                className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'audit'
                    ? 'border-admin-accent text-admin-accent'
                    : 'border-transparent text-admin-text-muted hover:text-admin-text-primary'
                }`}
              >
                Audit Log ({selectedCustomer.auditLogs.length})
              </button>
            </div>

            {/* TAB CONTENT: Overview / Edit Profile */}
            {activeTab === 'overview' && (
              <div className="space-y-5">
                {isEditing ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider">
                        Customer Name *
                      </label>
                      <Input
                        value={editForm.name || ''}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        placeholder="Customer name..."
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider">
                        Contact Number
                      </label>
                      <Input
                        value={editForm.phone || ''}
                        onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                        placeholder="e.g. 9876543210"
                        type="tel"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider">
                        Email Address
                      </label>
                      <Input
                        value={editForm.email || ''}
                        onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                        placeholder="e.g. client@example.com"
                        type="email"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider">
                        GSTIN
                      </label>
                      <Input
                        value={editForm.gstin || ''}
                        onChange={(e) => setEditForm({ ...editForm, gstin: e.target.value.toUpperCase() })}
                        placeholder="e.g. 18AABCU9603R1ZM"
                        maxLength={15}
                      />
                    </div>

                    <div className="space-y-1.5 col-span-2">
                      <label className="text-xs font-semibold text-admin-text-secondary uppercase tracking-wider">
                        Billing & Delivery Address
                      </label>
                      <Textarea
                        rows={3}
                        value={editForm.address || ''}
                        onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                        placeholder="Enter full physical address..."
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 bg-admin-bg-subtle/60 rounded-xl border border-admin-border space-y-1">
                      <span className="text-[11px] font-semibold text-admin-text-muted uppercase tracking-wider block">
                        Contact Phone
                      </span>
                      <p className="text-sm font-bold text-admin-text-primary font-mono flex items-center gap-2">
                        <Phone size={14} className="text-admin-accent" />
                        {selectedCustomer.customer.phone || '—'}
                      </p>
                    </div>

                    <div className="p-4 bg-admin-bg-subtle/60 rounded-xl border border-admin-border space-y-1">
                      <span className="text-[11px] font-semibold text-admin-text-muted uppercase tracking-wider block">
                        Email Address
                      </span>
                      <p className="text-sm font-semibold text-admin-text-primary flex items-center gap-2 truncate">
                        <Mail size={14} className="text-admin-accent" />
                        {selectedCustomer.customer.email || '—'}
                      </p>
                    </div>

                    <div className="p-4 bg-admin-bg-subtle/60 rounded-xl border border-admin-border space-y-1">
                      <span className="text-[11px] font-semibold text-admin-text-muted uppercase tracking-wider block">
                        GSTIN
                      </span>
                      <p className="text-sm font-bold text-admin-text-primary font-mono flex items-center gap-2">
                        <FileText size={14} className="text-admin-accent" />
                        {selectedCustomer.customer.gstin || '—'}
                      </p>
                    </div>

                    <div className="p-4 bg-admin-bg-subtle/60 rounded-xl border border-admin-border space-y-1">
                      <span className="text-[11px] font-semibold text-admin-text-muted uppercase tracking-wider block">
                        Source
                      </span>
                      <p className="text-sm font-semibold text-admin-text-primary capitalize">
                        {selectedCustomer.customer.created_via || 'manual'}
                      </p>
                    </div>

                    <div className="p-4 bg-admin-bg-subtle/60 rounded-xl border border-admin-border space-y-1 col-span-2">
                      <span className="text-[11px] font-semibold text-admin-text-muted uppercase tracking-wider block">
                        Billing & Delivery Address
                      </span>
                      <p className="text-sm text-admin-text-primary flex items-start gap-2">
                        <MapPin size={15} className="text-admin-accent shrink-0 mt-0.5" />
                        <span>{selectedCustomer.customer.address || 'No address provided.'}</span>
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: Linked Jobs */}
            {activeTab === 'ledger' && (
              <CustomerLedgerTab customer={selectedCustomer.customer} />
            )}

            {activeTab === 'jobs' && (
              <div className="space-y-3">
                {selectedCustomer.jobs.length === 0 ? (
                  <p className="text-sm text-admin-text-muted text-center py-8">
                    No repair jobs recorded for this customer yet.
                  </p>
                ) : (
                  <div className="border border-admin-border rounded-xl overflow-hidden divide-y divide-admin-border">
                    {selectedCustomer.jobs.map((job) => (
                      <div key={job.id} className="p-3.5 bg-admin-bg-surface flex items-center justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-admin-text-primary">{job.job_code}</span>
                            <Badge variant={job.status === 'Completed' ? 'success' : 'default'} className="text-xs">
                              {job.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-admin-text-secondary mt-0.5">
                            {job.reported_issue || 'No issue description'} · {formatDate(job.created_at)}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => router.push(`/jobs/${job.id}`)}
                          className="text-xs text-admin-accent"
                          rightIcon={<ArrowRight size={13} />}
                        >
                          View Job
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: Linked Counter Sales */}
            {activeTab === 'sales' && (
              <div className="space-y-3">
                {selectedCustomer.sales.length === 0 ? (
                  <p className="text-sm text-admin-text-muted text-center py-8">
                    No counter sales recorded for this customer yet.
                  </p>
                ) : (
                  <div className="border border-admin-border rounded-xl overflow-hidden divide-y divide-admin-border">
                    {selectedCustomer.sales.map((sale) => (
                      <div key={sale.id} className="p-3.5 bg-admin-bg-surface flex items-center justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-admin-text-primary">
                              {sale.invoice_number || sale.sale_code}
                            </span>
                            <Badge variant={sale.status === 'paid' ? 'success' : 'warning'} className="text-xs">
                              {sale.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-admin-text-secondary mt-0.5">
                            Total: {formatCurrency(sale.grand_total)} · {formatDate(sale.created_at)}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => router.push(`/sales/${sale.id}`)}
                          className="text-xs text-admin-accent"
                          rightIcon={<ArrowRight size={13} />}
                        >
                          View Sale
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: Invoices */}
            {activeTab === 'invoices' && (
              <div className="space-y-3">
                {selectedCustomer.loadingDetails ? (
                  <p className="text-sm text-admin-text-muted text-center py-8">
                    Loading customer invoices...
                  </p>
                ) : selectedCustomer.invoices.length === 0 ? (
                  <p className="text-sm text-admin-text-muted text-center py-8">
                    No invoices found for this customer yet.
                  </p>
                ) : (
                  <div className="border border-admin-border rounded-xl overflow-hidden divide-y divide-admin-border">
                    {selectedCustomer.invoices.map((inv) => {
                      const normStatus = normalizeInvoiceStatus(inv.status);
                      const grandTotal = Number(inv.grand_total || 0);
                      const amountPaid = Number(inv.amount_paid || 0);
                      const due = Math.max(0, grandTotal - amountPaid);
                      const badgeVariant =
                        normStatus === 'paid'
                          ? 'success'
                          : normStatus === 'partial' || normStatus === 'draft'
                            ? 'warning'
                            : normStatus === 'cancelled' || normStatus === 'amended'
                              ? 'neutral'
                              : 'danger';

                      return (
                        <div key={inv.id} className="p-3.5 bg-admin-bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold font-mono text-sm text-admin-text-primary">
                                {formatInvoiceCode(inv.invoice_code, inv.created_at)}
                              </span>
                              <Badge variant={badgeVariant} className="text-xs capitalize">
                                {normStatus}
                              </Badge>
                              <span className="text-xs text-admin-text-muted">
                                {(inv.jobs as any)?.job_code ? `Job ${(inv.jobs as any).job_code}` : 'Direct Sale'}
                              </span>
                            </div>
                            <p className="text-xs text-admin-text-secondary mt-1 tabular-nums">
                              Total: {formatCurrency(grandTotal)} · Paid: {formatCurrency(amountPaid)} · Due:{' '}
                              <span className={due > 0 ? 'font-semibold text-admin-danger' : 'font-semibold text-admin-success'}>
                                {formatCurrency(due)}
                              </span>
                              {' · '}{formatDate(inv.created_at)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={async () => {
                                setPrintState({ isOpen: true, percent: 20, message: 'Preparing invoice PDF...' });
                                try {
                                  await openInvoicePrint(
                                    { docType: 'final', invoiceId: inv.id },
                                    (percent, message) => setPrintState({ isOpen: true, percent, message })
                                  );
                                  setPrintState({ isOpen: true, percent: 100, message: 'Print dialog opened', isComplete: true });
                                  setTimeout(() => setPrintState(null), 1000);
                                } catch (e: any) {
                                  setPrintState(null);
                                  showToast(e?.message || 'Failed to print invoice', 'error');
                                }
                              }}
                              leftIcon={<Printer size={13} />}
                            >
                              Print
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => router.push(`/sales/${inv.id}`)}
                              className="text-xs text-admin-accent"
                              rightIcon={<ArrowRight size={13} />}
                            >
                              View
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: Audit Log */}
            {activeTab === 'audit' && (
              <div className="space-y-3">
                {selectedCustomer.auditLogs.length === 0 ? (
                  <p className="text-sm text-admin-text-muted text-center py-8">
                    No audit records logged for this customer.
                  </p>
                ) : (
                  <div className="border border-admin-border rounded-xl overflow-hidden divide-y divide-admin-border">
                    {selectedCustomer.auditLogs.map((log) => (
                      <div key={log.id} className="p-3.5 bg-admin-bg-surface flex items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <Badge variant={log.action === 'CREATE' ? 'success' : 'accent'} className="text-xs">
                              {log.action}
                            </Badge>
                            <span className="text-xs text-admin-text-muted font-medium">
                              {formatDate(log.created_at)}
                            </span>
                          </div>
                          {log.old_data && log.new_data && (
                            <p className="text-xs text-admin-text-secondary mt-1">
                              Updated fields: {Object.keys(log.new_data).filter((k) => (log.old_data as any)?.[k] !== (log.new_data as any)?.[k]).join(', ')}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      <PrintProgressModal state={printState} onClose={() => setPrintState(null)} />
    </div>
  );
}

export default function CustomersPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-admin-text-muted">Loading customers directory...</div>}>
      <CustomersDirectoryContent />
    </Suspense>
  );
}
