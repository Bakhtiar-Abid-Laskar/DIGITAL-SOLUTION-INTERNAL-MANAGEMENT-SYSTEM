"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { JobTypeItem } from "@/types/salary";
import { Plus, Edit2, Trash2, Tag, CheckCircle2, XCircle } from "lucide-react";
import JobTypeFormModal from "@/components/catalog/JobTypeFormModal";
import { PageHeader } from "@/components/common/PageHeader";
import { SearchFilterBar } from "@/components/common/SearchFilterBar";
import { DataTable, DataTableColumn } from "@/components/common/DataTable";
import { Button } from "@/components/common/Button";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmationModal } from "@/components/common/ConfirmationModal";
import { useToast } from "@/components/common/ToastProvider";
import { useDebounceValue } from '@repairshop/shared';

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});

export default function JobTypesPage() {
  const [jobTypes, setJobTypes] = useState<JobTypeItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<JobTypeItem | null>(null);

  const { showToast } = useToast();
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const fetchJobTypes = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('job_types')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      if (data) setJobTypes(data as JobTypeItem[]);
    } catch (err: unknown) {
      console.error(err);
      showToast('Failed to fetch job types.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchJobTypes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleActive = async (item: JobTypeItem) => {
    try {
      const { error } = await supabase
        .from('job_types')
        .update({ is_active: !item.is_active })
        .eq('id', item.id);
      if (error) throw error;
      showToast(`Job type "${item.title}" updated successfully.`, 'success');
      fetchJobTypes();
    } catch (err: unknown) {
      console.error(err);
      showToast('Failed to update status.', 'error');
    }
  };

  const handleDelete = (id: string, title: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Delete Job Type',
      message: `Are you sure you want to delete "${title}"? This cannot be undone. You can also deactivate it instead.`,
      onConfirm: async () => {
        const { error } = await supabase.from('job_types').delete().eq('id', id);
        if (error) {
          showToast('Failed to delete job type.', 'error');
        } else {
          showToast('Job type deleted successfully.', 'success');
          fetchJobTypes();
        }
        setConfirmModal(null);
      }
    });
  };

  const trimmedQuery = debouncedSearchQuery.trim().toLowerCase();
  const filtered = trimmedQuery
    ? jobTypes.filter(item => item.title.toLowerCase().includes(trimmedQuery))
    : jobTypes;

  const jobTypeColumns: DataTableColumn<JobTypeItem>[] = [
    {
      key: 'title',
      header: 'Job Type',
      width: 'w-[34%]',
      cell: (item) => (
        <span className="font-bold text-admin-text-primary block truncate" title={item.title}>
          {item.title}
        </span>
      ),
    },
    {
      key: 'charge',
      header: 'Customer Charge',
      width: 'w-[20%]',
      cell: (item) => (
        <span className="font-semibold text-admin-accent">
          {currency.format(item.customer_charge_amount || 0)}
        </span>
      ),
    },
    {
      key: 'incentive',
      header: 'Tech Incentive',
      width: 'w-[20%]',
      cell: (item) => (
        <span className="font-medium text-admin-success">
          +{currency.format(item.technician_incentive || 0)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: 'w-[14%]',
      cell: (item) => (
        <button
          type="button"
          onClick={() => handleToggleActive(item)}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
            item.is_active
              ? 'bg-admin-completed-bg text-admin-completed-fg border-admin-completed-fg/30'
              : 'bg-admin-urgent-bg text-admin-urgent-fg border-admin-urgent-fg/30'
          }`}
        >
          {item.is_active ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
          {item.is_active ? 'Active' : 'Inactive'}
        </button>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      width: 'w-[12%]',
      align: 'right',
      cell: (item) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => { setEditingItem(item); setShowModal(true); }}
            className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-accent-text hover:bg-admin-bg-subtle rounded-md transition-colors inline-flex items-center justify-center cursor-pointer"
            title="Edit Job Type"
            aria-label="Edit Job Type"
          >
            <Edit2 size={15} />
          </button>
          <button
            type="button"
            onClick={() => handleDelete(item.id, item.title)}
            className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-urgent-fg hover:bg-admin-urgent-bg/40 rounded-md transition-colors inline-flex items-center justify-center cursor-pointer"
            title="Delete Job Type"
            aria-label="Delete Job Type"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      <PageHeader
        title="Job Types & Rates"
        description="Configure service catalog types, base customer charges, and technician incentives."
        actions={
          <Button size="sm" leftIcon={<Plus size={15} />} onClick={() => { setEditingItem(null); setShowModal(true); }}>
            Add Job Type
          </Button>
        }
      />

      <SearchFilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search job types..."
        showClearButton={Boolean(searchQuery)}
        onClearFilters={() => setSearchQuery("")}
      />

      <DataTable
        data={filtered}
        columns={jobTypeColumns}
        keyExtractor={(item) => item.id}
        isLoading={loading}
        skeletonRows={5}
        skeletonCols={5}
        emptyState={
          <EmptyState
            icon={<Tag size={40} className="text-admin-text-muted" />}
            heading="No job types found"
            subtext="Create a new job type to enable automatic customer charge and incentive accrual."
            asCard={false}
          />
        }
        renderMobileCard={(item) => (
          <div className="space-y-2 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <p className="font-bold text-sm text-admin-text-primary truncate">{item.title}</p>
                <p className="text-xs text-admin-text-secondary mt-0.5">
                  Charge: <strong className="text-admin-accent">{currency.format(item.customer_charge_amount || 0)}</strong> · Tech: <strong className="text-admin-success">+{currency.format(item.technician_incentive || 0)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleToggleActive(item)}
                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${
                  item.is_active
                    ? 'bg-admin-completed-bg text-admin-completed-fg border-admin-completed-fg/30'
                    : 'bg-admin-urgent-bg text-admin-urgent-fg border-admin-urgent-fg/30'
                }`}
              >
                {item.is_active ? 'Active' : 'Inactive'}
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-admin-border">
              <button type="button" onClick={() => { setEditingItem(item); setShowModal(true); }} className="min-h-[44px] min-w-[44px] rounded-md text-admin-text-secondary hover:bg-admin-bg-subtle inline-flex items-center justify-center cursor-pointer" aria-label="Edit Job Type"><Edit2 size={16} /></button>
              <button type="button" onClick={() => handleDelete(item.id, item.title)} className="min-h-[44px] min-w-[44px] rounded-md text-admin-urgent-fg hover:bg-admin-urgent-bg/40 inline-flex items-center justify-center cursor-pointer" aria-label="Delete Job Type"><Trash2 size={16} /></button>
            </div>
          </div>
        )}
      />

      {showModal && (
        <JobTypeFormModal
          item={editingItem}
          onClose={() => { setShowModal(false); setEditingItem(null); }}
          onSuccess={() => { setShowModal(false); setEditingItem(null); fetchJobTypes(); }}
        />
      )}

      {confirmModal?.isOpen && (
        <ConfirmationModal
          title={confirmModal.title}
          message={confirmModal.message}
          isDestructive={true}
          onConfirm={confirmModal.onConfirm}
          onCancel={() => setConfirmModal(null)}
        />
      )}
    </div>
  );
}
