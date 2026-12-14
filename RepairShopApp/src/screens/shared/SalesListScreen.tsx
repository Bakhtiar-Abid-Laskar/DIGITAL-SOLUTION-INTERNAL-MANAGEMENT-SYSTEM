import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, SectionList, FlatList, RefreshControl, Platform, TextInput } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import AppHeader from '../../components/common/AppHeader';
import { AppPressable } from '../../components/common/AppPressable';
import EmptyState from '../../components/common/EmptyState';
import { SkeletonList } from '../../components/common/SkeletonCard';
import { colors, radius, spacing, typography, shadow } from '../../tokens';
import { useBottomInsetPadding } from '../../hooks/useBottomInsetPadding';
import {
  formatCurrency,
  formatDate,
  formatInvoiceCode,
  useDebounceValue,
  getInvoiceStatusFilterValues,
  buildSafeOrIlikeClause,
  buildInvoiceSearchOrClause,
  normalizeInvoiceStatus,
  parseSaleTabFilter,
} from '@repairshop/shared';
import { Receipt, FileText, Search, X } from 'lucide-react-native';

export type UnifiedSaleItem = {
  id: string;
  source: 'Sale' | 'Job';
  code: string;
  customer_name: string;
  date: string;
  amount: number;
  status: string;
};

type SaleFilterTab = 'all' | 'paid' | 'unpaid' | 'partial' | 'draft' | 'amended' | 'cancelled';

const FILTER_TABS: { value: SaleFilterTab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'paid', label: 'Paid' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'partial', label: 'Partial' },
  { value: 'draft', label: 'Draft' },
  { value: 'amended', label: 'Amended' },
  { value: 'cancelled', label: 'Cancelled' },
];

function getInvoiceStatusVisuals(status: string) {
  const s = normalizeInvoiceStatus(status);
  if (s === 'paid') {
    return {
      label: 'PAID',
      fill: colors.statusCompletedBg,
      ink: colors.statusCompletedFg,
      border: colors.statusCompletedBorder,
      stripe: colors.statusCompletedFg,
      amountColor: colors.statusCompletedFg,
      strike: false,
    };
  }
  if (s === 'partial') {
    return {
      label: 'PARTIAL',
      fill: colors.statusWaitingBg,
      ink: colors.statusWaitingFg,
      border: colors.statusWaitingBorder,
      stripe: colors.statusWaitingFg,
      amountColor: colors.statusWaitingFg,
      strike: false,
    };
  }
  if (s === 'cancelled') {
    return {
      label: 'CANCELLED',
      fill: colors.statusUrgentBg,
      ink: colors.statusUrgentFg,
      border: colors.statusUrgentBorder,
      stripe: colors.statusUrgentFg,
      amountColor: colors.textMuted,
      strike: true,
    };
  }
  if (s === 'amended') {
    return {
      label: 'AMENDED',
      fill: colors.borderSubtle,
      ink: colors.textSecondary,
      border: colors.border,
      stripe: colors.textMuted,
      amountColor: colors.textMuted,
      strike: true,
    };
  }
  if (s === 'draft') {
    return {
      label: 'DRAFT',
      fill: colors.tintBlue,
      ink: colors.primary,
      border: colors.borderBlueTint,
      stripe: colors.primary,
      amountColor: colors.textPrimary,
      strike: false,
    };
  }
  return {
    label: 'UNPAID',
    fill: colors.statusUrgentBg,
    ink: colors.statusUrgentFg,
    border: colors.statusUrgentBorder,
    stripe: colors.statusUrgentFg,
    amountColor: colors.statusUrgentFg,
    strike: false,
  };
}

interface SaleListItemProps {
  item: UnifiedSaleItem;
  onPress: (id: string) => void;
}

const SaleListItem = React.memo(function SaleListItem({ item, onPress }: SaleListItemProps) {
  const vis = getInvoiceStatusVisuals(item.status);
  const Icon = item.source === 'Sale' ? Receipt : FileText;

  return (
    <AppPressable
      style={[styles.card, { borderLeftColor: vis.stripe }]}
      onPress={() => onPress(item.id)}
      accessibilityRole="button"
      accessibilityLabel={`Invoice ${item.code}, ${item.customer_name}, ${formatCurrency(item.amount)}, ${vis.label}`}
    >
      <View style={styles.cardRow}>
        <View style={[styles.receiptBadge, { backgroundColor: vis.fill }]}>
          <Icon size={20} color={vis.ink} />
        </View>
        <View style={styles.cardCenter}>
          <View style={styles.cardTopRow}>
            <Text style={styles.codeText} numberOfLines={1}>{item.code}</Text>
            <Text
              style={[
                styles.amountText,
                { color: vis.amountColor },
                vis.strike && styles.amountStrike,
              ]}
            >
              {formatCurrency(item.amount)}
            </Text>
          </View>
          <View style={styles.cardBottomRow}>
            <View style={styles.metaCol}>
              <Text style={styles.customerText} numberOfLines={1}>{item.customer_name}</Text>
              <Text style={styles.dateText}>{item.date ? formatDate(item.date) : 'Unknown Date'}</Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: vis.fill, borderColor: vis.border }]}>
              <Text style={[styles.statusText, { color: vis.ink }]}>{vis.label}</Text>
            </View>
          </View>
        </View>
      </View>
    </AppPressable>
  );
});

export default function SalesListScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const bottomPadding = useBottomInsetPadding('nav');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<SaleFilterTab>('all');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);

  useEffect(() => {
    const nextStatus = route.params?.status;
    const nextSearch = route.params?.search;
    if (nextStatus !== undefined || nextSearch !== undefined) {
      const parsed = parseSaleTabFilter(nextStatus);
      if (parsed) {
        setStatusFilter(parsed);
      }
      if (typeof nextSearch === 'string') {
        setSearchQuery(nextSearch);
      }
      navigation.setParams({ status: undefined, search: undefined });
    }
  }, [route.params?.status, route.params?.search, navigation]);

  // TanStack Query with caching for Sales List
  const {
    data: items = [],
    isLoading: loading,
    isRefetching: refreshing,
    refetch,
  } = useQuery<UnifiedSaleItem[]>({
    queryKey: ['mobile-sales', debouncedSearchQuery, statusFilter],
    queryFn: async () => {
      let matchedSaleIds: string[] = [];
      const itemClause = buildSafeOrIlikeClause(['serial_number', 'item_name'], debouncedSearchQuery);
      if (itemClause) {
        const { data: itemMatches } = await supabase
          .from('invoice_items')
          .select('invoice_id')
          .or(itemClause)
          .limit(200);
        if (itemMatches && itemMatches.length > 0) {
          matchedSaleIds = Array.from(new Set(itemMatches.map(i => i.invoice_id).filter(Boolean)));
        }
      }

      let query = supabase
        .from('invoices')
        .select('id, invoice_code, customer_name, created_at, grand_total, status, job_id')
        .order('created_at', { ascending: false });

      const statusValues = getInvoiceStatusFilterValues(statusFilter);
      if (statusValues) {
        query = query.in('status', statusValues);
      }

      const invoiceOr = buildInvoiceSearchOrClause(debouncedSearchQuery, {
        textColumns: ['customer_name'],
        phoneColumns: ['customer_contact'],
        matchedInvoiceIds: matchedSaleIds,
      });
      if (invoiceOr) {
        query = query.or(invoiceOr);
      }

      const { data: invoicesData, error } = await query.limit(100);
      if (error) throw error;

      return (invoicesData || []).map((inv: any) => ({
        id: inv.id,
        source: inv.job_id ? 'Job' : 'Sale',
        code: inv.invoice_code ? formatInvoiceCode(inv.invoice_code, inv.created_at) : '—',
        customer_name: inv.customer_name || 'Unknown',
        date: inv.created_at,
        amount: Number(inv.grand_total) || 0,
        status: inv.status,
      }));
    },
    staleTime: 60 * 1000,
  });

  // Real-time invalidation on invoice changes
  useEffect(() => {
    const channel = supabase
      .channel('mobile-sales-realtime-channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, () => {
        queryClient.invalidateQueries({ queryKey: ['mobile-sales'] });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const sections = useMemo(() => {
    const allowedStatuses = getInvoiceStatusFilterValues(statusFilter);
    const filtered = allowedStatuses
      ? items.filter((item) => allowedStatuses.includes(item.status) || allowedStatuses.includes((item.status || '').toLowerCase()))
      : items;

    const groups = new Map<string, UnifiedSaleItem[]>();
    for (const item of filtered) {
      const monthLabel = item.date
        ? new Date(item.date).toLocaleDateString('en-IN', {
            month: 'long',
            year: 'numeric',
            timeZone: 'Asia/Kolkata',
          })
        : 'Unknown Month';
      const arr = groups.get(monthLabel);
      if (arr) {
        arr.push(item);
      } else {
        groups.set(monthLabel, [item]);
      }
    }
    return Array.from(groups.entries()).map(([title, data]) => ({ title, data }));
  }, [items, statusFilter]);

  const onRefresh = useCallback(() => {
    refetch();
  }, [refetch]);

  const handleOpenDetail = useCallback((id: string) => {
    navigation.navigate('SaleDetail', { invoiceId: id });
  }, [navigation]);

  const renderItem = useCallback(({ item }: { item: UnifiedSaleItem }) => {
    return <SaleListItem item={item} onPress={handleOpenDetail} />;
  }, [handleOpenDetail]);

  return (
    <View style={styles.container}>
      <AppHeader title="Sales" showBack={true} />

      <View style={styles.searchContainer}>
        <View style={[styles.searchBox, isSearchFocused && styles.searchBoxFocused]}>
          <Search size={18} color={isSearchFocused ? colors.primary : colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by code, customer, product, serial no..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <AppPressable
              style={styles.clearSearchBtn}
              onPress={() => setSearchQuery('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <X size={16} color={colors.textMuted} />
            </AppPressable>
          )}
        </View>

        <View style={styles.chipsWrap}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsContent}
            data={FILTER_TABS}
            keyExtractor={(t) => t.value}
            renderItem={({ item: tab }) => {
              const active = statusFilter === tab.value;
              return (
                <AppPressable
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setStatusFilter(tab.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{tab.label}</Text>
                </AppPressable>
              );
            }}
          />
          <LinearGradient
            colors={['rgba(255,255,255,0)', colors.surface]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            pointerEvents="none"
            style={styles.edgeMask}
          />
        </View>
      </View>

      {loading && !refreshing ? (
        <SkeletonList count={5} />
      ) : sections.length === 0 ? (
        <EmptyState
          icon={Receipt}
          message="No Sales Found"
          subMessage="Completed jobs and direct sales matching your filter will appear here."
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          extraData={`${statusFilter}|${debouncedSearchQuery}`}
          keyboardShouldPersistTaps="handled"
          renderItem={renderItem}
          stickySectionHeadersEnabled={true}
          renderSectionHeader={({ section }) => (
            <View style={styles.monthHeader}>
              <Text style={styles.monthHeaderText}>{section.title}</Text>
              <Text style={styles.monthCountText}>{section.data.length}</Text>
            </View>
          )}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={7}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  searchContainer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    height: 44,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: spacing.sm,
  },
  searchBoxFocused: {
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  searchInput: {
    flex: 1,
    marginLeft: spacing.sm,
    color: colors.textPrimary,
    fontSize: 15,
  },
  clearSearchBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: -spacing.xs,
  },
  chipsWrap: {
    position: 'relative',
  },
  chipsContent: {
    gap: spacing.sm,
    paddingRight: spacing.xxl,
    paddingBottom: spacing.xs,
  },
  edgeMask: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: spacing.xs,
    width: 24,
  },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.textInverse,
  },
  monthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.background,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  monthHeaderText: {
    ...typography.label,
    color: colors.textSecondary,
  },
  monthCountText: {
    ...typography.caption,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: colors.textMuted,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderLeftWidth: 4,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    ...shadow.card,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  receiptBadge: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardCenter: {
    flex: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
    gap: spacing.sm,
  },
  codeText: {
    ...typography.bodyBold,
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
    flex: 1,
  },
  amountText: {
    ...typography.h3,
    fontVariant: ['tabular-nums'],
  },
  amountStrike: {
    textDecorationLine: 'line-through',
  },
  cardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  metaCol: {
    flex: 1,
  },
  customerText: {
    ...typography.body,
    color: colors.textPrimary,
    marginBottom: 2,
  },
  dateText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  statusBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  statusText: {
    ...typography.label,
    fontSize: 10,
  },
});
