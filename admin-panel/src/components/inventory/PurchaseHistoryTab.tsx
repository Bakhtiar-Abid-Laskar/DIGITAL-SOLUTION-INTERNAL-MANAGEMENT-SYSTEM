"use client";

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import {
  PurchaseWithDetails,
  getFullImageUrl,
  getISTDateRangeUTC,
  getImageThumbnailUrl,
  getSignedUrlCached,
  isGoogleDriveUrl,
  isPdfDocumentUrl,
  formatCurrency,
  sanitizeSearchTerm,
  useDebounceValue,
} from '@repairshop/shared';
import { Search, Filter, Calendar, Building2, Package, Eye, ExternalLink, Image as ImageIcon, Plus, FileText, ArrowUpDown, X } from 'lucide-react';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { FILTER_FIELD_CLASSES } from '../common/SearchFilterBar';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { EmptyState } from '../common/EmptyState';
import { formatDate } from '@/utils/formatDate';
import dynamic from 'next/dynamic';

const PurchaseDetailModal = dynamic(
  () => import('./PurchaseDetailModal'),
  { ssr: false }
);

interface PurchaseHistoryTabProps {
  onOpenIntakeModal: () => void;
  refreshKey?: number;
}

export function PurchaseHistoryTab({ onOpenIntakeModal, refreshKey = 0 }: PurchaseHistoryTabProps) {
  const [purchases, setPurchases] = useState<PurchaseWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounceValue(searchQuery, 300);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [dateError, setDateError] = useState<string | null>(null);
  const [selectedPurchase, setSelectedPurchase] = useState<PurchaseWithDetails | null>(null);
  const [signedInvoiceUrls, setSignedInvoiceUrls] = useState<Record<string, string>>({});
  const requestSeqRef = useRef(0);

  const PAGE_SIZE = 15;

  const fetchPurchases = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    const rangeCheck = getISTDateRangeUTC(startDate, endDate);
    if (!rangeCheck.isValid) {
      setDateError(rangeCheck.error || 'Invalid date range.');
      setPurchases([]);
      setLoading(false);
      return;
    }

    setDateError(null);
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_purchase_history', {
        p_search: sanitizeSearchTerm(debouncedSearch) || null,
        p_start_date: startDate || null,
        p_end_date: endDate || null,
        p_limit: PAGE_SIZE,
        p_offset: (currentPage - 1) * PAGE_SIZE,
      });

      if (reqId !== requestSeqRef.current) return;
      if (error) throw error;
      const rows = (data || []) as PurchaseWithDetails[];
      setPurchases(rows);

      const urlEntries = await Promise.all(
        rows
          .filter((row) => Boolean(row.invoice_image_url))
          .map(async (row) => {
            try {
              const signed = await getSignedUrlCached(supabase, 'purchase-invoices', row.invoice_image_url);
              return signed ? ([row.purchase_id, signed] as const) : null;
            } catch {
              return null;
            }
          })
      );
      if (reqId === requestSeqRef.current) {
        const nextMap: Record<string, string> = {};
        urlEntries.forEach((entry) => {
          if (entry) nextMap[entry[0]] = entry[1];
        });
        setSignedInvoiceUrls(nextMap);
      }
    } catch (err) {
      if (reqId !== requestSeqRef.current) return;
      console.error('Error fetching purchase history:', err);
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [debouncedSearch, startDate, endDate, currentPage]);

  useEffect(() => {
    fetchPurchases();

    const channel = supabase
      .channel('admin-purchase-history-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchases' }, () => {
        fetchPurchases();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchPurchases, refreshKey]);

  const columns: DataTableColumn<PurchaseWithDetails>[] = [
    {
      key: 'code',
      header: 'PO & Date',
      width: 'w-[16%]',
      cell: (item) => (
        <div className="min-w-0">
          <div className="font-mono font-bold text-xs text-admin-brand truncate" title={item.purchase_code}>
            {item.purchase_code}
          </div>
          <div className="text-[11px] text-admin-text-muted truncate">{formatDate(item.purchase_date)}</div>
        </div>
      ),
    },
    {
      key: 'supplier',
      header: 'Supplier',
      width: 'w-[20%]',
      cell: (item) => (
        <div className="min-w-0">
          <div className="font-semibold text-admin-text-primary text-sm truncate" title={item.supplier_name}>
            {item.supplier_name}
          </div>
          {item.supplier_phone && (
            <div className="text-xs text-admin-text-muted truncate">{item.supplier_phone}</div>
          )}
        </div>
      ),
    },
    {
      key: 'product',
      header: 'Product',
      width: 'w-[22%]',
      cell: (item) => (
        <div className="min-w-0">
          <div className="font-semibold text-admin-text-primary text-sm truncate" title={item.product_name}>
            {item.product_name}
          </div>
          {item.product_sku && (
            <span className="inline-block text-[10px] font-mono bg-admin-bg-subtle px-1.5 rounded border border-admin-border text-admin-text-muted truncate max-w-full">
              {item.product_sku}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Qty',
      width: 'w-[9%]',
      align: 'center',
      cell: (item) => (
        <span className="font-bold text-admin-text-primary">
          {item.quantity} <span className="text-xs font-normal text-admin-text-muted">{item.product_unit}</span>
        </span>
      ),
    },
    {
      key: 'rate',
      header: 'Cost Rate',
      width: 'w-[11%]',
      align: 'right',
      hideBelow: 'lg',
      cell: (item) => <span className="font-medium text-admin-text-secondary">{formatCurrency(item.purchase_rate)}</span>,
    },
    {
      key: 'total',
      header: 'Total',
      width: 'w-[12%]',
      align: 'right',
      cell: (item) => <span className="font-bold text-admin-text-primary">{formatCurrency(item.total_amount)}</span>,
    },
    {
      key: 'doc',
      header: 'Invoice',
      width: 'w-[10%]',
      align: 'center',
      hideBelow: 'lg',
      cell: (item) => {
        if (!item.invoice_image_url) {
          return <span className="text-xs text-admin-text-muted">—</span>;
        }
        const resolvedUrl = signedInvoiceUrls[item.purchase_id];
        const isGDrive = isGoogleDriveUrl(item.invoice_image_url);
        const isPdf = isPdfDocumentUrl(item.invoice_image_url);
        const thumb = resolvedUrl ? getImageThumbnailUrl(resolvedUrl, 150) : null;
        const href = (resolvedUrl && (getFullImageUrl(resolvedUrl) || resolvedUrl)) || undefined;

        if (!href) {
          return <span className="text-xs text-admin-text-muted">...</span>;
        }

        return (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1.5 px-2 py-1 bg-admin-bg-subtle hover:bg-admin-bg-hover rounded-lg border border-admin-border transition-colors text-xs font-medium text-admin-brand"
            title={isGDrive ? 'Open in Google Drive' : isPdf ? 'View Invoice PDF' : 'View Invoice Image'}
          >
            {isPdf ? (
              <FileText size={14} className="shrink-0" />
            ) : thumb ? (
              <Image
                src={thumb}
                alt="Invoice Thumb"
                width={20}
                height={20}
                className="w-5 h-5 object-cover rounded shrink-0"
                unoptimized
              />
            ) : (
              <ImageIcon size={14} className="shrink-0" />
            )}
            <span>View</span>
            <ExternalLink size={11} className="text-admin-text-muted shrink-0" />
          </a>
        );
      },
    },
  ];

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-admin-bg-surface p-4 rounded-xl border border-admin-border shadow-sm w-full min-w-0">
        <div className="flex-1 flex flex-wrap items-center gap-3 min-w-0">
          {/* Search Box */}
          <div className="relative w-full min-w-0 sm:flex-1 sm:min-w-[200px] sm:max-w-md">
            <Input
              type="text"
              placeholder="Search by PO code, supplier, product, or invoice ID..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-9 pr-11 w-full"
            />
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-text-muted pointer-events-none" />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-admin-text-muted hover:text-admin-text-primary rounded-md hover:bg-admin-bg-hover transition-colors cursor-pointer"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Date Filters */}
          <div className={FILTER_FIELD_CLASSES.datePair}>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setCurrentPage(1);
              }}
              className={`h-11 sm:h-10 text-sm sm:text-xs ${FILTER_FIELD_CLASSES.date}`}
              placeholder="Start Date"
              aria-label="Purchase Start Date"
            />
            <span className="text-xs text-admin-text-muted sm:px-0.5">to</span>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setCurrentPage(1);
              }}
              className={`h-11 sm:h-10 text-sm sm:text-xs ${FILTER_FIELD_CLASSES.date}`}
              placeholder="End Date"
              aria-label="Purchase End Date"
            />
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                  setCurrentPage(1);
                }}
                className="text-xs text-admin-brand hover:underline shrink-0 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          {dateError && (
            <p className="w-full text-xs text-admin-danger font-medium">{dateError}</p>
          )}
        </div>

        <Button
          size="sm"
          variant="primary"
          leftIcon={<Plus size={15} />}
          onClick={onOpenIntakeModal}
        >
          Log Purchase
        </Button>
      </div>

      {/* Responsive Table / Mobile Card List */}
      <DataTable
        data={purchases}
        columns={columns}
        keyExtractor={(item) => item.purchase_id}
        onRowClick={(item) => setSelectedPurchase(item)}
        isLoading={loading}
        skeletonRows={6}
        skeletonCols={5}
        emptyState={
          <EmptyState
            icon={<Package size={40} className="text-admin-text-muted" />}
            heading="No Purchase Records Found"
            subtext="Log your first inventory purchase intake with supplier details to track purchase history."
            asCard={false}
            action={
              <Button size="sm" leftIcon={<Plus size={14} />} onClick={onOpenIntakeModal}>
                Log First Purchase
              </Button>
            }
          />
        }
        renderMobileCard={(item) => (
          <div className="space-y-2 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <p className="font-mono font-bold text-xs text-admin-brand truncate">{item.purchase_code}</p>
                <p className="font-semibold text-sm text-admin-text-primary truncate">{item.product_name}</p>
                <p className="text-xs text-admin-text-muted truncate">{item.supplier_name}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-bold text-sm text-admin-text-primary">{formatCurrency(item.total_amount)}</p>
                <p className="text-xs text-admin-text-muted">{item.quantity} {item.product_unit}</p>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs text-admin-text-muted">
              <span>{formatDate(item.purchase_date)}</span>
              <div className="flex items-center gap-3">
                <span>Rate: {formatCurrency(item.purchase_rate)}</span>
                {item.invoice_image_url && signedInvoiceUrls[item.purchase_id] ? (
                  <a
                    href={getFullImageUrl(signedInvoiceUrls[item.purchase_id]) || signedInvoiceUrls[item.purchase_id]}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 font-semibold text-admin-brand hover:underline"
                  >
                    <span>View Invoice</span>
                    <ExternalLink size={11} />
                  </a>
                ) : null}
              </div>
            </div>
          </div>
        )}
        footer={
          currentPage > 1 || purchases.length >= PAGE_SIZE ? (
            <div className="p-4 border-t border-admin-border flex flex-wrap justify-between items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-admin-text-muted">Page {currentPage}</span>
              <Button
                size="sm"
                variant="secondary"
                disabled={purchases.length < PAGE_SIZE}
                onClick={() => setCurrentPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Purchase Detail Modal */}
      {selectedPurchase && (
        <PurchaseDetailModal
          purchase={selectedPurchase}
          onClose={() => setSelectedPurchase(null)}
        />
      )}
    </div>
  );
}
