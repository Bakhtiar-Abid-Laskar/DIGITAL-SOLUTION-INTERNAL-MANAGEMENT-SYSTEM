"use client";

import { Suspense, useEffect, useState, useMemo, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { 
  Package, 
  Download, 
  RefreshCw, 
  Wrench, 
  DollarSign,
  Boxes,
  Bell,
  RotateCcw,
  CheckCircle2,
  AlertCircle
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { SearchFilterBar, FILTER_FIELD_CLASSES } from "@/components/common/SearchFilterBar";
import { DataTable, DataTableColumn } from "@/components/common/DataTable";
import { Button } from "@/components/common/Button";
import { Select } from "@/components/common/Select";
import { Badge } from "@/components/common/Badge";
import { ErrorState } from "@/components/common/ErrorState";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmationModal } from "@/components/common/ConfirmationModal";
import { Pagination } from "@/components/common/Pagination";
import { useToast } from "@/components/common/ToastProvider";
import { formatCurrency, parseMaterialTabFilter, sanitizeSearchTerm, useDebounceValue } from '@repairshop/shared';
import { formatDate } from "@/utils/formatDate";
import { exportMaterialsToCSV, MaterialExportRow } from "@/utils/materialsCsv";

interface AllottedMaterialRow {
  id: string;
  material_name: string;
  quantity: number;
  unit_cost: number;
  total_cost: number;
  status: 'allotted' | 'returned' | 'used';
  allotted_at: string;
  returned_at?: string | null;
  technician_id?: string | null;
  technician_name: string;
  job_id?: string | null;
  job_code?: string | null;
  customer_name?: string | null;
  inventory_id?: string | null;
  notes?: string | null;
  source: 'material_allotments' | 'job_materials';
}

function MaterialsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [allotments, setAllotments] = useState<AllottedMaterialRow[]>([]);
  const [activeTab, setActiveTab] = useState<'allotted' | 'returned' | 'all'>(
    () => parseMaterialTabFilter(searchParams.get("status")) || "allotted"
  );
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("search") || "");
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);
  const [selectedTech, setSelectedTech] = useState<string>(() => searchParams.get("technician") || "ALL");

  useEffect(() => {
    const parsedTab = parseMaterialTabFilter(searchParams.get("status"));
    if (parsedTab) {
      setActiveTab(parsedTab);
    }
    setSearchQuery(searchParams.get("search") || "");
    setSelectedTech(searchParams.get("technician") || "ALL");
    setCurrentPage(1);
  }, [searchParams]);
  const [returningId, setReturningId] = useState<string | null>(null);
  const [notifyingId, setNotifyingId] = useState<string | null>(null);
  const [returnConfirmRow, setReturnConfirmRow] = useState<AllottedMaterialRow | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 20;

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // 1. Fetch from material_allotments (the dedicated holding table)
      const { data: allotData, error: allotError } = await supabase
        .from("material_allotments")
        .select(`
          id,
          job_id,
          inventory_id,
          product_id,
          technician_id,
          allotted_by,
          quantity,
          status,
          allotted_at,
          returned_at,
          returned_by,
          notes,
          technician:users!material_allotments_technician_id_fkey ( id, name ),
          allotted_by_user:users!material_allotments_allotted_by_fkey ( id, name ),
          inventory ( id, item_name, unit, cost_price, selling_rate ),
          product:products ( id, name, unit ),
          job:jobs ( id, job_code, customer_name, technician_id, technician:users!jobs_technician_id_fkey(name) )
        `)
        .order("allotted_at", { ascending: false });

      if (allotError) throw allotError;

      // 2. Fetch unconfirmed job_materials (only active checkouts that have not yet been completed/used)
      const { data: jobMatsData, error: jobMatsError } = await supabase
        .from("job_materials")
        .select(`
          id,
          job_id,
          inventory_id,
          product_id,
          technician_id,
          material_name,
          quantity,
          added_qty,
          used_qty,
          remaining_qty,
          unit_cost,
          total_cost,
          status,
          checkout_status,
          usage_confirmed_at,
          created_at,
          returned_at,
          technicians:users!job_materials_technician_id_fkey ( id, name ),
          jobs ( id, job_code, customer_name, status, technician_id, technician:users!jobs_technician_id_fkey(name) )
        `)
        .neq("checkout_status", "confirmed")
        .neq("status", "used")
        .is("usage_confirmed_at", null)
        .order("created_at", { ascending: false })
        .limit(200);

      if (jobMatsError) throw jobMatsError;

      // Format material_allotments rows
      const formattedAllotments: AllottedMaterialRow[] = (allotData || []).map((row: any) => {
        const itemName = row.inventory?.item_name || row.product?.name || 'Material';
        const unitCost = Number(row.inventory?.cost_price || row.inventory?.selling_rate || 0);
        const qty = Number(row.quantity || 0);
        const techName = row.technician?.name || row.job?.technician?.name || "Unassigned";

        let rowStatus: 'allotted' | 'returned' | 'used' = 'allotted';
        if (row.status === 'returned' || row.returned_at) {
          rowStatus = 'returned';
        } else if (row.status === 'used' || qty <= 0) {
          rowStatus = 'used';
        } else {
          rowStatus = 'allotted';
        }

        return {
          id: row.id,
          material_name: itemName,
          quantity: qty,
          unit_cost: unitCost,
          total_cost: qty * unitCost,
          status: rowStatus,
          allotted_at: row.allotted_at || new Date().toISOString(),
          returned_at: row.returned_at,
          technician_id: row.technician_id || row.job?.technician_id || null,
          technician_name: techName,
          job_id: row.job_id,
          job_code: row.job?.job_code || null,
          customer_name: row.job?.customer_name || null,
          inventory_id: row.inventory_id,
          notes: row.notes,
          source: 'material_allotments',
        };
      });

      // Format unconfirmed job_materials rows (only pending items currently checked out on active jobs)
      const formattedJobMats: AllottedMaterialRow[] = (jobMatsData || [])
        .filter((row: any) => {
          const jobStatus = row.jobs?.status;
          // Discard items where parent job is already completed, delivered, or cancelled
          if (jobStatus === 'Completed' || jobStatus === 'Delivered' || jobStatus === 'Cancelled') {
            return false;
          }
          // Discard items already confirmed or marked used
          if (row.status === 'used' || row.checkout_status === 'confirmed' || row.usage_confirmed_at != null) {
            return false;
          }
          return Number(row.quantity || 0) > 0;
        })
        .map((row: any) => {
          const qty = Number(row.quantity || 0);
          const unitCost = Number(row.unit_cost || 0);
          const techName = row.technicians?.name || row.jobs?.technician?.name || "Unassigned";

          return {
            id: row.id,
            material_name: row.material_name,
            quantity: qty,
            unit_cost: unitCost,
            total_cost: row.total_cost ? Number(row.total_cost) : qty * unitCost,
            status: (row.status === 'returned' ? 'returned' : 'allotted') as any,
            allotted_at: row.created_at || new Date().toISOString(),
            returned_at: row.returned_at,
            technician_id: row.technician_id || row.jobs?.technician_id || null,
            technician_name: techName,
            job_id: row.job_id,
            job_code: row.jobs?.job_code || null,
            customer_name: row.jobs?.customer_name || null,
            inventory_id: row.inventory_id,
            notes: row.jobs?.job_code ? `Checked out for ${row.jobs.job_code}` : null,
            source: 'job_materials',
          };
        });

      // Combine both dedicated holding allotments and active unconfirmed job checkouts
      const combinedMaterials = [...formattedAllotments, ...formattedJobMats].sort(
        (a, b) => new Date(b.allotted_at).getTime() - new Date(a.allotted_at).getTime()
      );
      setAllotments(combinedMaterials);
    } catch (err: any) {
      console.error("Error fetching materials:", err.message);
      setError(err.message || "Failed to load materials data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();

    // Subscribe to realtime changes on material_allotments and job_materials
    const channel = supabase
      .channel('admin_materials_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'material_allotments' },
        () => {
          fetchData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'job_materials' },
        () => {
          fetchData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchData]);

  const handleNotify = async (row: AllottedMaterialRow) => {
    if (!row.technician_id) {
      showToast("No technician assigned to notify.", "error");
      return;
    }
    setNotifyingId(row.id);
    try {
      if (row.source === 'material_allotments') {
        const { error } = await supabase.rpc('notify_technician_allocated_material', {
          p_allotment_id: row.id
        });
        if (error) throw error;
      } else {
        // Fallback for direct notifications table insert
        const { error } = await supabase.from('notifications').insert({
          recipient_user_id: row.technician_id,
          job_id: row.job_id || null,
          message: `Please return leftover ${row.quantity} unit(s) of ${row.material_name} to stock.`,
          channel: 'push',
          status: 'pending',
          sent_at: new Date().toISOString()
        });
        if (error) throw error;
      }
      showToast(`Notification sent to ${row.technician_name}.`, "success");
    } catch (err: any) {
      showToast("Error sending notification: " + err.message, "error");
    } finally {
      setNotifyingId(null);
    }
  };

  const handleReturn = (row: AllottedMaterialRow) => {
    setReturnConfirmRow(row);
  };

  const confirmReturnMaterial = async () => {
    const row = returnConfirmRow;
    if (!row) return;
    setReturnConfirmRow(null);
    setReturningId(row.id);
    try {
      const { data: session } = await supabase.auth.getSession();
      const userId = session?.session?.user?.id;

      if (row.source === 'material_allotments') {
        const { error } = await supabase.rpc('return_allocated_material', {
          p_allotment_id: row.id,
          p_user_id: userId || null
        });
        if (error) throw error;
      } else {
        // Fallback for legacy job_materials return
        const { error } = await supabase.from('job_materials').update({
          status: 'returned',
          returned_at: new Date().toISOString()
        }).eq('id', row.id);
        if (error) throw error;
      }

      showToast(`Returned ${row.quantity} unit(s) of ${row.material_name} to stock.`, "success");
      fetchData();
    } catch (e: any) {
      showToast("Failed to return material: " + e.message, "error");
    } finally {
      setReturningId(null);
    }
  };

  const uniqueTechnicians = useMemo(() => {
    const techMap = new Map<string, string>();
    allotments.forEach((m) => {
      if (m.technician_id && m.technician_name && m.technician_name !== "Unassigned") {
        techMap.set(m.technician_id, m.technician_name);
      }
    });
    return Array.from(techMap.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allotments]);

  const filteredMaterials = useMemo(() => {
    const q = sanitizeSearchTerm(debouncedSearchQuery).toLowerCase();
    return allotments.filter((m) => {
      // Tab filter
      if (activeTab === 'allotted' && m.status !== 'allotted') return false;
      if (activeTab === 'returned' && m.status !== 'returned') return false;

      // Search filter
      const matchSearch =
        !q ||
        m.material_name.toLowerCase().includes(q) ||
        (m.job_code && m.job_code.toLowerCase().includes(q)) ||
        (m.customer_name && m.customer_name.toLowerCase().includes(q)) ||
        m.technician_name.toLowerCase().includes(q);

      // Tech filter
      const matchTech =
        selectedTech === "ALL" || m.technician_id === selectedTech;

      return matchSearch && matchTech;
    });
  }, [allotments, activeTab, debouncedSearchQuery, selectedTech]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, debouncedSearchQuery, selectedTech]);

  const totalPages = Math.max(1, Math.ceil(filteredMaterials.length / PAGE_SIZE));
  const paginatedMaterials = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredMaterials.slice(start, start + PAGE_SIZE);
  }, [filteredMaterials, currentPage]);

  const summary = useMemo(() => {
    const activeHoldings = allotments.filter((m) => m.status === 'allotted');
    const totalUnitsHeld = activeHoldings.reduce((sum, m) => sum + m.quantity, 0);
    const totalCostHeld = activeHoldings.reduce((sum, m) => sum + m.total_cost, 0);
    const returnedCount = allotments.filter((m) => m.status === 'returned').length;

    return {
      activeCount: activeHoldings.length,
      totalUnitsHeld,
      totalCostHeld,
      returnedCount,
    };
  }, [allotments]);

  const exportData: MaterialExportRow[] = useMemo(() => {
    return filteredMaterials.map((m) => ({
      id: m.id,
      material_name: m.material_name,
      quantity: m.quantity,
      unit_cost: m.unit_cost,
      total_cost: m.total_cost,
      created_at: m.allotted_at,
      technician_name: m.technician_name,
      job_code: m.job_code || "",
      customer_name: m.customer_name || "",
    }));
  }, [filteredMaterials]);

  return (
    <div className="space-y-6 h-full flex flex-col max-w-7xl mx-auto w-full">
      <PageHeader
        title="Allocated Materials"
        description="Track and reconcile materials held by field technicians and allocated to repair jobs."
        actions={
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw size={14} />}
              onClick={fetchData}
            >
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Download size={14} />}
              onClick={() => exportMaterialsToCSV(exportData)}
              disabled={filteredMaterials.length === 0}
            >
              Export CSV
            </Button>
          </div>
        }
      />

      {/* Top Stat Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          title="Active Allocations"
          value={summary.activeCount}
          detail={`${summary.returnedCount} returned items in ledger`}
          icon={<Boxes size={18} />}
          tone="info"
        />
        <StatCard
          title="Units Held by Technicians"
          value={summary.totalUnitsHeld}
          detail="Pending return to central stock"
          icon={<Package size={18} />}
          tone="warning"
        />
        <StatCard
          title="Total Value in Field"
          value={formatCurrency(summary.totalCostHeld)}
          detail="Combined valuation of parts held"
          icon={<DollarSign size={18} />}
          tone="success"
        />
      </div>

      {/* Filter Tabs + Search Bar */}
      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-admin-border pb-1">
          <button
            onClick={() => {
              setActiveTab('allotted');
              setCurrentPage(1);
            }}
            className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'allotted'
                ? 'border-admin-accent text-admin-accent'
                : 'border-transparent text-admin-text-muted hover:text-admin-text-primary'
            }`}
          >
            Pending Holdings ({allotments.filter(m => m.status === 'allotted').length})
          </button>
          <button
            onClick={() => {
              setActiveTab('returned');
              setCurrentPage(1);
            }}
            className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'returned'
                ? 'border-admin-accent text-admin-accent'
                : 'border-transparent text-admin-text-muted hover:text-admin-text-primary'
            }`}
          >
            Returned to Stock ({allotments.filter(m => m.status === 'returned').length})
          </button>
          <button
            onClick={() => {
              setActiveTab('all');
              setCurrentPage(1);
            }}
            className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'all'
                ? 'border-admin-accent text-admin-accent'
                : 'border-transparent text-admin-text-muted hover:text-admin-text-primary'
            }`}
          >
            All Ledger Records ({allotments.length})
          </button>
        </div>

        <SearchFilterBar
          searchQuery={searchQuery}
          onSearchChange={(val) => {
            setSearchQuery(val);
            setCurrentPage(1);
          }}
          searchPlaceholder="Search by material, job code, customer, or technician..."
          showClearButton={Boolean(searchQuery || selectedTech !== "ALL")}
          onClearFilters={() => {
            setSearchQuery("");
            setSelectedTech("ALL");
            setCurrentPage(1);
            if (searchParams.toString()) {
              router.replace('/materials');
            }
          }}
        >
          <div className={FILTER_FIELD_CLASSES.select}>
            <Select
              value={selectedTech}
              onChange={(e) => {
                setSelectedTech(e.target.value);
                setCurrentPage(1);
              }}
              className="h-11 sm:h-10 w-full text-sm"
              aria-label="Filter by Technician"
            >
              <option value="ALL">All Technicians</option>
              {uniqueTechnicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.name}
                </option>
              ))}
            </Select>
          </div>
        </SearchFilterBar>
      </div>

      {/* Main Table */}
      {error ? (
        <ErrorState message={error} onRetry={fetchData} />
      ) : (
        <DataTable<AllottedMaterialRow>
          data={paginatedMaterials}
          isLoading={loading}
          skeletonRows={5}
          skeletonCols={6}
          keyExtractor={(row) => row.id}
          columns={[
            {
              key: 'material',
              header: 'Material / Part',
              width: 'w-[22%]',
              cell: (row) => (
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-admin-bg-subtle border border-admin-border text-admin-text-secondary flex items-center justify-center shrink-0">
                    <Package size={14} />
                  </div>
                  <div className="min-w-0">
                    <span className="font-semibold text-admin-text-primary leading-tight block truncate" title={row.material_name}>
                      {row.material_name}
                    </span>
                    {row.notes && (
                      <span className="text-[11px] text-admin-text-muted block truncate" title={row.notes}>
                        {row.notes}
                      </span>
                    )}
                  </div>
                </div>
              ),
            },
            {
              key: 'technician',
              header: 'Technician',
              width: 'w-[16%]',
              cell: (row) => (
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 rounded-full bg-admin-accent/10 border border-admin-accent/20 flex items-center justify-center text-admin-accent text-xs font-bold shrink-0">
                    {row.technician_name[0].toUpperCase()}
                  </div>
                  <span
                    className={`truncate text-xs font-medium ${row.technician_name === 'Unassigned' ? 'text-admin-text-muted italic' : 'text-admin-text-primary'}`}
                    title={row.technician_name}
                  >
                    {row.technician_name}
                  </span>
                </div>
              ),
            },
            {
              key: 'job',
              header: 'Source Job',
              width: 'w-[17%]',
              hideBelow: 'lg',
              cell: (row) =>
                row.job_code ? (
                  <button
                    type="button"
                    onClick={() => row.job_id && router.push(`/jobs/${row.job_id}`)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-admin-accent-dim text-admin-accent hover:bg-admin-accent/20 font-semibold text-xs transition-colors cursor-pointer max-w-full"
                    title={`${row.job_code}${row.customer_name ? ` (${row.customer_name})` : ''}`}
                  >
                    <Wrench size={12} className="shrink-0" />
                    <span className="truncate">{row.job_code}</span>
                  </button>
                ) : (
                  <span className="text-admin-text-muted text-xs">—</span>
                ),
            },
            {
              key: 'quantity',
              header: 'Qty',
              width: 'w-[9%]',
              align: 'center',
              cell: (row) => (
                <span
                  className={`inline-block px-2 py-0.5 rounded-full font-mono font-bold text-xs border ${
                    row.status === 'allotted'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : row.status === 'used'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {row.quantity}
                </span>
              ),
            },
            {
              key: 'unit_cost',
              header: 'Unit Cost',
              width: 'w-[10%]',
              align: 'right',
              hideBelow: 'xl',
              cell: (row) => (
                <span className="text-admin-text-secondary text-xs font-medium">
                  {formatCurrency(row.unit_cost)}
                </span>
              ),
            },
            {
              key: 'total_cost',
              header: 'Value',
              width: 'w-[11%]',
              align: 'right',
              cell: (row) => (
                <span className="font-bold text-admin-text-primary text-xs tabular-nums">
                  {formatCurrency(row.total_cost)}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              width: 'w-[13%]',
              cell: (row) => (
                <div className="space-y-0.5 min-w-0">
                  <div>
                    {row.status === 'returned' ? (
                      <Badge variant="success">Returned</Badge>
                    ) : row.status === 'used' ? (
                      <Badge variant="neutral">Used</Badge>
                    ) : (
                      <Badge variant="warning">Holding</Badge>
                    )}
                  </div>
                  <div className="text-[11px] text-admin-text-muted truncate">{formatDate(row.allotted_at)}</div>
                </div>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              width: 'w-[18%]',
              align: 'right',
              cell: (row) => (
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {row.status === 'allotted' && (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="px-2.5 text-xs text-admin-text-secondary"
                        isLoading={notifyingId === row.id}
                        onClick={() => handleNotify(row)}
                        title="Remind technician to return part"
                        leftIcon={<Bell size={12} />}
                      >
                        Notify
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="px-2.5 text-xs text-admin-completed-text border-admin-completed-border bg-admin-completed-bg/50 hover:bg-admin-completed-bg"
                        isLoading={returningId === row.id}
                        onClick={() => handleReturn(row)}
                        title="Return part to central inventory"
                        leftIcon={<RotateCcw size={12} />}
                      >
                        Return
                      </Button>
                    </>
                  )}
                  {row.status === 'returned' && (
                    <span className="text-xs text-admin-text-secondary inline-flex items-center gap-1">
                      <CheckCircle2 size={12} className="text-admin-completed-text" /> Done
                    </span>
                  )}
                  {row.status === 'used' && (
                    <span className="text-xs text-admin-text-secondary inline-flex items-center gap-1">
                      <CheckCircle2 size={12} className="text-admin-progress-text" /> Used
                    </span>
                  )}
                </div>
              ),
            },
          ]}
          emptyState={
            <EmptyState
              heading="No allocated materials found"
              subtext={
                activeTab === 'allotted'
                  ? 'All technicians have zero outstanding parts holding. No pending items.'
                  : 'No records matched your search or filters.'
              }
              asCard={false}
            />
          }
          renderMobileCard={(row) => (
            <div className="space-y-2 min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-admin-text-primary truncate">{row.material_name}</p>
                  <p className="text-xs text-admin-text-secondary truncate">
                    Tech: {row.technician_name} {row.job_code ? `· ${row.job_code}` : ''}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-sm text-admin-text-primary tabular-nums">{formatCurrency(row.total_cost)}</p>
                  <p className="text-xs text-admin-text-secondary tabular-nums">{row.quantity} unit(s)</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-admin-border">
                <span className="text-[11px] text-admin-text-secondary">{formatDate(row.allotted_at)}</span>
                <div className="flex items-center gap-2">
                  {row.status === 'allotted' ? (
                    <>
                      <Button variant="ghost" size="sm" className="px-2.5 text-xs" isLoading={notifyingId === row.id} onClick={() => handleNotify(row)} leftIcon={<Bell size={12} />}>Notify</Button>
                      <Button variant="outline" size="sm" className="px-2.5 text-xs text-admin-completed-text border-admin-completed-border bg-admin-completed-bg/50" isLoading={returningId === row.id} onClick={() => handleReturn(row)} leftIcon={<RotateCcw size={12} />}>Return</Button>
                    </>
                  ) : (
                    <Badge variant={row.status === 'returned' ? 'success' : 'neutral'}>{row.status}</Badge>
                  )}
                </div>
              </div>
            </div>
          )}
          footer={
            filteredMaterials.length > 0 ? (
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={filteredMaterials.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
              />
            ) : undefined
          }
        />
      )}

      {returnConfirmRow && (
        <ConfirmationModal
          title="Return Material to Inventory"
          message={`Return ${returnConfirmRow.quantity} unit(s) of "${returnConfirmRow.material_name}" to central inventory?`}
          confirmText="Return to Stock"
          isDestructive={false}
          onConfirm={confirmReturnMaterial}
          onCancel={() => setReturnConfirmRow(null)}
        />
      )}
    </div>
  );
}

export default function MaterialsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-admin-text-muted">Loading allocated materials...</div>}>
      <MaterialsPageContent />
    </Suspense>
  );
}
