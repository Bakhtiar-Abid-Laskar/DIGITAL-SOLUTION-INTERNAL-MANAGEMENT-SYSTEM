"use client";

import { Suspense, useEffect, useState, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  InventoryStockViewRow,
  InventorySummaryCounts,
  EMPTY_INVENTORY_SUMMARY,
  inventoryViewRowToWithProduct,
  parseInventoryStockFilter,
  parseInventorySummary,
  buildSafeOrIlikeClause,
  sanitizeSearchTerm,
  useDebounceValue,
  formatCurrency,
} from '@repairshop/shared';
import { Plus, Edit2, Trash2, AlertTriangle, Package, PlusCircle, History, Layers, Tag } from "lucide-react";
import dynamic from "next/dynamic";

const InventoryFormModal = dynamic(
  () => import("@/components/inventory/InventoryFormModal"),
  { ssr: false }
);
const PurchaseIntakeModal = dynamic(
  () => import("@/components/inventory/PurchaseIntakeModal"),
  { ssr: false }
);
const AddStockModal = dynamic(
  () => import("@/components/inventory/AddStockModal"),
  { ssr: false }
);
const StockSerialBackfillModal = dynamic(
  () => import("@/components/inventory/StockSerialBackfillModal"),
  { ssr: false }
);
const PurchaseHistoryTab = dynamic(
  () => import("@/components/inventory/PurchaseHistoryTab").then((mod) => mod.PurchaseHistoryTab),
  {
    ssr: false,
    loading: () => <DataTableSkeleton rows={6} cols={7} hasFilterBar={false} />
  }
);
import { PageHeader } from "@/components/common/PageHeader";
import { Tabs, TabItem } from "@/components/common/Tabs";
import { SearchFilterBar } from "@/components/common/SearchFilterBar";
import { DataTable, DataTableColumn } from "@/components/common/DataTable";
import { Button } from "@/components/common/Button";
import { DataTableSkeleton } from "@/components/common/Skeleton";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmationModal } from "@/components/common/ConfirmationModal";
import { useToast } from "@/components/common/ToastProvider";
import { Pagination } from "@/components/common/Pagination";
import { formatDate } from "@/utils/formatDate";

type StockFilter = 'all' | 'low_stock' | 'out_of_stock';

function InventoryPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<'inventory' | 'purchases'>(() =>
    searchParams.get("tab") === "purchases" ? "purchases" : "inventory"
  );
  const [stockFilter, setStockFilter] = useState<StockFilter>(() =>
    parseInventoryStockFilter(searchParams.get("stock")) || "all"
  );
  const [inventory, setInventory] = useState<InventoryStockViewRow[]>([]);
  const [summary, setSummary] = useState<InventorySummaryCounts>(EMPTY_INVENTORY_SUMMARY);
  const [loading, setLoading] = useState(true);
  
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("search") || "");
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [purchaseRefreshKey, setPurchaseRefreshKey] = useState(0);
  const requestSeqRef = useRef(0);
  const PAGE_SIZE = 20;

  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAddStockModal, setShowAddStockModal] = useState(false);
  const [showSerialModal, setShowSerialModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryStockViewRow | null>(null);
  
  const { showToast } = useToast();
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const fetchInventory = useCallback(async (cancelled = false) => {
    const reqId = ++requestSeqRef.current;
    if (!cancelled) setLoading(true);
    try {
      const searchTrim = sanitizeSearchTerm(debouncedSearchQuery);
      let query = supabase
        .from('inventory_stock_view')
        .select('*', { count: 'exact' })
        .order('name', { ascending: true });

      if (stockFilter === 'low_stock') {
        query = query.eq('is_low_stock', true);
      } else if (stockFilter === 'out_of_stock') {
        query = query.eq('is_out_of_stock', true);
      }

      const searchOr = buildSafeOrIlikeClause(['name', 'sku'], searchTrim);
      if (searchOr) {
        query = query.or(searchOr);
      }

      const from = (currentPage - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.range(from, to);

      const [listRes, summaryRes] = await Promise.all([
        query,
        supabase.rpc('get_inventory_summary', { p_search: searchTrim || null }),
      ]);
        
      if (cancelled || reqId !== requestSeqRef.current) return;
      if (listRes.error) throw listRes.error;
      if (summaryRes.error) throw summaryRes.error;

      if (listRes.data) setInventory(listRes.data as InventoryStockViewRow[]);
      if (listRes.count !== null) setTotalPages(Math.ceil(listRes.count / PAGE_SIZE) || 1);
      setSummary(parseInventorySummary(summaryRes.data));
    } catch (err: unknown) {
      if (cancelled || reqId !== requestSeqRef.current) return;
      console.error(err);
      showToast('Failed to fetch inventory.', 'error');
    } finally {
      if (!cancelled && reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [currentPage, debouncedSearchQuery, stockFilter, showToast]);

  useEffect(() => {
    setSearchQuery(searchParams.get("search") || "");
    const parsedStock = parseInventoryStockFilter(searchParams.get("stock"));
    setStockFilter(parsedStock || "all");
    if (searchParams.has("tab")) {
      setActiveTab(searchParams.get("tab") === "purchases" ? "purchases" : "inventory");
    } else if (searchParams.has("stock")) {
      setActiveTab("inventory");
    }
    setCurrentPage(1);
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    fetchInventory(cancelled);
    
    const channel = supabase.channel('admin-inventory-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory' }, () => {
        fetchInventory();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        fetchInventory();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchases' }, () => {
        fetchInventory();
        setPurchaseRefreshKey((k) => k + 1);
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [fetchInventory]);

  const handleDelete = (productId: string, name: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Delete Item',
      message: `Are you sure you want to delete "${name}"? This will remove all associated stock data.`,
      onConfirm: async () => {
        let { error } = await supabase.from('products').delete().eq('id', productId);
        if (error && error.code === '23503') {
          const { error: softDeleteError } = await supabase.from('products').update({ is_active: false }).eq('id', productId);
          error = softDeleteError;
        }

        if (error) {
          showToast('Failed to delete item. It might be used in existing invoices.', 'error');
        } else {
          showToast('Item deleted successfully.', 'success');
          fetchInventory();
        }
        setConfirmModal(null);
      }
    });
  };

  const tabs: TabItem[] = [
    {
      id: 'inventory',
      label: `Current Stock & Items (${summary.total_count})`,
      icon: <Layers size={16} />,
    },
    {
      id: 'purchases',
      label: 'Purchase History',
      icon: <History size={16} />,
    },
  ];

  const inventoryColumns: DataTableColumn<InventoryStockViewRow>[] = [
    {
      key: 'name',
      header: 'Item',
      width: 'w-[28%]',
      cell: (item) => {
        const isAlert = item.needs_reorder;
        const name = item.name || 'Unknown Product';
        return (
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              {isAlert && <AlertTriangle size={14} className={item.is_out_of_stock ? "text-admin-danger shrink-0" : "text-admin-urgent-fg shrink-0"} />}
              <span className="font-semibold text-admin-text-primary truncate" title={name}>
                {name}
              </span>
            </div>
            <div className="text-xs text-admin-text-muted truncate" title={item.sku || undefined}>
              {item.sku ? `SKU: ${item.sku}` : 'No SKU'} · {item.unit || 'Pcs'}
            </div>
          </div>
        );
      },
    },
    {
      key: 'sku',
      header: 'SKU',
      width: 'w-[12%]',
      hideBelow: 'xl',
      cell: (item) => (
        <span className="font-mono text-xs text-admin-text-muted block truncate" title={item.sku || '-'}>
          {item.sku || '-'}
        </span>
      ),
    },
    {
      key: 'qty',
      header: 'Qty',
      width: 'w-[12%]',
      align: 'center',
      cell: (item) => {
        const badgeClass = item.is_out_of_stock
          ? 'bg-admin-danger/10 text-admin-danger border border-admin-danger/30'
          : item.is_low_stock
          ? 'bg-admin-urgent-bg text-admin-urgent-fg border border-admin-urgent-fg/20'
          : 'bg-admin-bg-subtle text-admin-text-primary border border-admin-border';
        return (
          <div className="inline-flex flex-col items-center">
            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold font-mono ${badgeClass}`}>
              {item.quantity}
            </span>
            <span className="text-[11px] text-admin-text-muted xl:hidden mt-0.5">
              Min {item.low_stock_threshold}
            </span>
          </div>
        );
      },
    },
    {
      key: 'purchase_rate',
      header: 'Cost Rate',
      width: 'w-[12%]',
      align: 'right',
      hideBelow: 'lg',
      cell: (item) => (
        <span className="font-medium text-admin-text-secondary">
          {formatCurrency(item.purchase_rate || 0)}
        </span>
      ),
    },
    {
      key: 'selling_rate',
      header: 'Sell Rate',
      width: 'w-[12%]',
      align: 'right',
      cell: (item) => (
        <span className="font-semibold text-admin-text-primary">
          {formatCurrency(item.selling_rate || 0)}
        </span>
      ),
    },
    {
      key: 'threshold',
      header: 'Min',
      width: 'w-[8%]',
      align: 'center',
      hideBelow: 'xl',
      cell: (item) => (
        <span className="text-admin-text-muted text-xs font-mono">{item.low_stock_threshold}</span>
      ),
    },
    {
      key: 'updated',
      header: 'Updated',
      width: 'w-[11%]',
      hideBelow: 'xl',
      cell: (item) => (
        <span className="text-admin-text-muted text-xs block truncate">
          {formatDate(item.last_updated)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      width: 'w-[17%]',
      align: 'right',
      cell: (item) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => { setEditingItem(item); setShowSerialModal(true); }}
            className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-accent-text hover:bg-admin-bg-subtle rounded-md transition-colors inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
            title="Manage Tracked Serials"
            aria-label="Manage Tracked Serials"
          >
            <Tag size={15} />
          </button>
          <button
            type="button"
            onClick={() => { setEditingItem(item); setShowAddStockModal(true); }}
            className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-accent-text hover:bg-admin-bg-subtle rounded-md transition-colors inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
            title="Quick Add Stock"
            aria-label="Quick Add Stock"
          >
            <PlusCircle size={15} />
          </button>
          <button
            type="button"
            onClick={() => { setEditingItem(item); setShowEditModal(true); }}
            className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-accent-text hover:bg-admin-bg-subtle rounded-md transition-colors inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
            title="Edit Item Details"
            aria-label="Edit Item Details"
          >
            <Edit2 size={15} />
          </button>
          <button
            type="button"
            onClick={() => handleDelete(item.product_id, item.name)}
            className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-[36px] sm:min-w-[36px] text-admin-text-secondary hover:text-admin-urgent-fg hover:bg-admin-urgent-bg/40 rounded-md transition-colors inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
            title="Delete Item"
            aria-label="Delete Item"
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
        title="Inventory & Purchases" 
        description="Manage your shop's stock, log supplier purchase intake, and track purchase history."
        actions={
          <div className="flex items-center gap-2">
            <Button 
              size="sm" 
              variant="primary"
              leftIcon={<Plus size={15} />} 
              onClick={() => setShowPurchaseModal(true)}
            >
              Log Purchase
            </Button>
          </div>
        }
      />

      {/* Standardized Tabs */}
      <Tabs
        items={tabs}
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as 'inventory' | 'purchases')}
      />

      {activeTab === 'purchases' ? (
        <PurchaseHistoryTab
          onOpenIntakeModal={() => setShowPurchaseModal(true)}
          refreshKey={purchaseRefreshKey}
        />
      ) : (
        <>
          <SearchFilterBar
            searchQuery={searchQuery}
            onSearchChange={(val) => {
              setSearchQuery(val);
              setCurrentPage(1);
            }}
            searchPlaceholder="Search by product name or SKU..."
            showClearButton={Boolean(searchQuery || stockFilter !== 'all')}
            onClearFilters={() => {
              setSearchQuery("");
              setStockFilter("all");
              setCurrentPage(1);
              if (searchParams.toString()) {
                router.replace('/inventory');
              }
            }}
            actions={
              summary.attention_count > 0 ? (
                <div className="flex items-center gap-2 text-admin-urgent-fg bg-admin-urgent-bg px-3 py-1.5 rounded-lg font-semibold text-xs border border-admin-urgent-fg/20">
                  <AlertTriangle size={14} />
                  <span>
                    {summary.attention_count} {summary.attention_count === 1 ? 'item' : 'items'} running low
                  </span>
                </div>
              ) : undefined
            }
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${summary.total_count})` },
                  { id: 'low_stock', label: `Low Stock (${summary.low_stock_count})` },
                  { id: 'out_of_stock', label: `Out of Stock (${summary.out_of_stock_count})` },
                ] as const
              ).map((chip) => {
                const isActive = stockFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setStockFilter(chip.id);
                      setCurrentPage(1);
                    }}
                    aria-pressed={isActive}
                    className={`min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer tabular-nums ${
                      isActive
                        ? 'bg-admin-accent text-white border-admin-accent'
                        : 'bg-admin-bg-subtle text-admin-text-secondary border-admin-border hover:text-admin-text-primary'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </SearchFilterBar>

          <DataTable
            data={inventory}
            columns={inventoryColumns}
            keyExtractor={(item) => item.id}
            isLoading={loading}
            skeletonRows={6}
            skeletonCols={6}
            rowClassName={(item) =>
              item.needs_reorder ? 'bg-admin-urgent-bg/10' : undefined
            }
            emptyState={
              <EmptyState
                icon={<Package size={40} className="text-admin-text-muted" />}
                heading="No inventory items found"
                subtext="Try adjusting your search query or log a new purchase intake."
                asCard={false}
                action={
                  <Button size="sm" leftIcon={<Plus size={14} />} onClick={() => setShowPurchaseModal(true)}>
                    Log Purchase Intake
                  </Button>
                }
              />
            }
            renderMobileCard={(item) => {
              const badgeClass = item.is_out_of_stock
                ? 'bg-admin-danger/10 text-admin-danger border border-admin-danger/30'
                : item.is_low_stock
                ? 'bg-admin-urgent-bg text-admin-urgent-fg border border-admin-urgent-fg/20'
                : 'bg-admin-bg-subtle text-admin-text-primary border border-admin-border';
              return (
                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {item.needs_reorder && <AlertTriangle size={14} className={item.is_out_of_stock ? "text-admin-danger shrink-0" : "text-admin-urgent-fg shrink-0"} />}
                        <span className="font-semibold text-admin-text-primary truncate">
                          {item.name || 'Unknown Product'}
                        </span>
                      </div>
                      <p className="text-xs text-admin-text-muted truncate">
                        {item.sku ? `SKU: ${item.sku}` : 'No SKU'} · {item.unit || 'Pcs'}
                      </p>
                    </div>
                    <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-bold font-mono ${badgeClass}`}>
                      Qty: {item.quantity}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-admin-text-secondary">
                    <span>Cost: {formatCurrency(item.purchase_rate || 0)} · Sell: <strong className="text-admin-text-primary">{formatCurrency(item.selling_rate || 0)}</strong></span>
                    <span>Min: {item.low_stock_threshold}</span>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-admin-border">
                    <button type="button" onClick={() => { setEditingItem(item); setShowSerialModal(true); }} className="min-h-[44px] min-w-[44px] rounded-md text-admin-text-secondary hover:bg-admin-bg-subtle inline-flex items-center justify-center cursor-pointer" aria-label="Manage Tracked Serials"><Tag size={16} /></button>
                    <button type="button" onClick={() => { setEditingItem(item); setShowAddStockModal(true); }} className="min-h-[44px] min-w-[44px] rounded-md text-admin-text-secondary hover:bg-admin-bg-subtle inline-flex items-center justify-center cursor-pointer" aria-label="Quick Add Stock"><PlusCircle size={16} /></button>
                    <button type="button" onClick={() => { setEditingItem(item); setShowEditModal(true); }} className="min-h-[44px] min-w-[44px] rounded-md text-admin-text-secondary hover:bg-admin-bg-subtle inline-flex items-center justify-center cursor-pointer" aria-label="Edit Item Details"><Edit2 size={16} /></button>
                    <button type="button" onClick={() => handleDelete(item.product_id, item.name)} className="min-h-[44px] min-w-[44px] rounded-md text-admin-urgent-fg hover:bg-admin-urgent-bg/40 inline-flex items-center justify-center cursor-pointer" aria-label="Delete Item"><Trash2 size={16} /></button>
                  </div>
                </div>
              );
            }}
            footer={
              inventory.length > 0 ? (
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                />
              ) : undefined
            }
          />
        </>
      )}

      {/* Two-Step Purchase Intake Modal */}
      {showPurchaseModal && (
        <PurchaseIntakeModal
          onClose={() => setShowPurchaseModal(false)}
          onSuccess={() => {
            setShowPurchaseModal(false);
            fetchInventory();
            setPurchaseRefreshKey((k) => k + 1);
            showToast('Purchase order logged and stock updated.', 'success');
          }}
        />
      )}

      {/* Inventory Item Edit Modal */}
      {showEditModal && editingItem && (
        <InventoryFormModal
          onClose={() => { setShowEditModal(false); setEditingItem(null); }}
          item={inventoryViewRowToWithProduct(editingItem)}
          onSuccess={() => {
            setShowEditModal(false);
            setEditingItem(null);
            fetchInventory();
            showToast('Product details updated', 'success');
          }}
        />
      )}

      {/* Progressive Stock Serial Backfill Modal */}
      {showSerialModal && editingItem && (
        <StockSerialBackfillModal
          item={inventoryViewRowToWithProduct(editingItem)}
          onClose={() => { setShowSerialModal(false); setEditingItem(null); }}
          onSuccess={() => {
            showToast("Serials registered successfully!", "success");
            fetchInventory();
          }}
        />
      )}

      {/* Quick Add Stock Modal */}
      {showAddStockModal && editingItem && (
        <AddStockModal 
          item={inventoryViewRowToWithProduct(editingItem)}
          onClose={() => { setShowAddStockModal(false); setEditingItem(null); }}
          onSuccess={() => { setShowAddStockModal(false); setEditingItem(null); fetchInventory(); showToast('Stock added successfully', 'success'); }}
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

export default function InventoryPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-admin-text-muted">Loading inventory...</div>}>
      <InventoryPageContent />
    </Suspense>
  );
}
