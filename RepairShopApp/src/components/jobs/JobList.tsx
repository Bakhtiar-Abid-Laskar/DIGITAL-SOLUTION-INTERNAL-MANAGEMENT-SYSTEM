import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TextInput, RefreshControl, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AppPressable } from '../common/AppPressable';
import { Search, Inbox, AlertTriangle, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Job } from '../../types/job';
import { canMarkJobDelivered, formatCurrency, POSTGREST_EXCLUDED_INVOICE_STATUS_LIST } from '@repairshop/shared';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { mapErrorToUserMessage } from '../../utils/errorMessages';
import JobCard from './JobCard';
import SkeletonCard from '../common/SkeletonCard';
import EmptyState from '../common/EmptyState';
import AppHeader from '../common/AppHeader';
import BottomSheet from '../common/BottomSheet';
import Button from '../common/Button';
import { colors, radius, spacing, typography } from '../../tokens';
import { useBottomInsetPadding } from '../../hooks/useBottomInsetPadding';

export interface TabDefinition {
  label: string;
  value: string;
  count?: number;
}

interface JobListProps {
  title: string;
  jobs: (Job & { technician_name?: string })[];
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onJobPress: (jobId: string) => void;
  statusTabs: TabDefinition[];
  activeStatusTab: string;
  onStatusTabChange: (tabValue: string) => void;
  priorityTabs?: TabDefinition[];
  activePriorityTab?: string;
  onPriorityTabChange?: (tabValue: string) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  emptyStateHeading?: string;
  emptyStateSubtext?: string;
  showPriorityFilter?: boolean;
  rightHeaderIcon?: React.ReactNode;
  onRightHeaderPress?: () => void;
  isDashboard?: boolean;
  unreadCount?: number;
  /** Called when user taps Load More — provide for server-paginated screens */
  onLoadMore?: () => void;
  /** Shows a spinner in the footer while loading the next page */
  loadingMore?: boolean;
  /** Whether there are more items to fetch; hides the button when false */
  hasMore?: boolean;
  /** Enables the green "Mark as Delivered" quick action on non-Delivered cards for Admin/Reception */
  canMarkDelivered?: boolean;
  /** Callback after a job is marked Delivered from a card */
  onJobDelivered?: () => void;
}

export default function JobList({
  title,
  jobs,
  loading,
  refreshing,
  onRefresh,
  onJobPress,
  statusTabs,
  activeStatusTab,
  onStatusTabChange,
  priorityTabs,
  activePriorityTab,
  onPriorityTabChange,
  searchQuery,
  onSearchQueryChange,
  emptyStateHeading = "No jobs found",
  emptyStateSubtext = "Try adjusting your filters or search query.",
  showPriorityFilter = true,
  rightHeaderIcon,
  onRightHeaderPress,
  isDashboard = false,
  unreadCount = 0,
  onLoadMore,
  loadingMore = false,
  hasMore = false,
  canMarkDelivered = false,
  onJobDelivered,
}: JobListProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = useBottomInsetPadding('nav');
  const { role } = useAuth();
  const { showToast } = useToast();
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [checkingDeliverId, setCheckingDeliverId] = useState<string | null>(null);
  const [deliverSaving, setDeliverSaving] = useState(false);
  const [deliverConfirm, setDeliverConfirm] = useState<{
    job: Job;
    pendingBalance: number;
    hasInvoice: boolean;
  } | null>(null);

  const allowDeliverRole = canMarkDelivered && (role === 'admin' || role === 'receptionist');

  const handleRequestMarkDelivered = useCallback(async (job: Job) => {
    if (!canMarkJobDelivered(role, job.status)) return;
    try {
      setCheckingDeliverId(job.id);
      const { data: invRows, error: invErr } = await supabase
        .from('invoices')
        .select('id, grand_total, amount_paid, status')
        .eq('job_id', job.id)
        .not('status', 'in', POSTGREST_EXCLUDED_INVOICE_STATUS_LIST);
      if (invErr) throw invErr;

      const rows = invRows || [];
      const pendingBalance = rows.reduce(
        (sum, inv: any) => sum + Math.max(0, Number(inv.grand_total || 0) - Number(inv.amount_paid || 0)),
        0
      );
      setDeliverConfirm({
        job,
        pendingBalance,
        hasInvoice: rows.length > 0,
      });
    } catch (err: any) {
      showToast({
        title: 'Error',
        message: mapErrorToUserMessage(err),
        type: 'error',
      });
    } finally {
      setCheckingDeliverId(null);
    }
  }, [role, showToast]);

  const handleConfirmDeliver = async () => {
    if (!deliverConfirm) return;
    if (!canMarkJobDelivered(role, deliverConfirm.job.status)) return;
    try {
      setDeliverSaving(true);
      const { error } = await supabase
        .from('jobs')
        .update({ status: 'Delivered' })
        .eq('id', deliverConfirm.job.id);
      if (error) throw error;

      showToast({
        title: 'Marked as Delivered',
        message: `${deliverConfirm.job.job_code} is now Delivered.`,
        type: 'success',
      });
      setDeliverConfirm(null);
      onJobDelivered?.();
    } catch (err: any) {
      showToast({
        title: 'Delivery Update Failed',
        message: mapErrorToUserMessage(err),
        type: 'error',
      });
    } finally {
      setDeliverSaving(false);
    }
  };

  const renderJobItem = useCallback(({ item, index }: { item: Job & { technician_name?: string }, index: number }) => (
    <JobCard
      job={item}
      index={index}
      onPress={onJobPress}
      isTechnicianView={role === 'technician'}
      canMarkDelivered={allowDeliverRole}
      onMarkDelivered={handleRequestMarkDelivered}
      delivering={checkingDeliverId === item.id}
    />
  ), [onJobPress, role, allowDeliverRole, handleRequestMarkDelivered, checkingDeliverId]);

  const renderPriorityTab = useCallback(({ item: tab }: { item: TabDefinition }) => (
    <AppPressable
      style={[styles.chip, activePriorityTab === tab.value && styles.chipActive]}
      onPress={() => onPriorityTabChange && onPriorityTabChange(tab.value)}
    >
      <Text style={[styles.chipText, activePriorityTab === tab.value && styles.chipTextActive]}>
        {tab.label} {tab.count !== undefined ? `(${tab.count})` : ''}
      </Text>
    </AppPressable>
  ), [activePriorityTab, onPriorityTabChange]);

  const renderStatusTab = useCallback(({ item: tab }: { item: TabDefinition }) => (
    <AppPressable
      style={[styles.chip, activeStatusTab === tab.value && styles.chipActive]}
      onPress={() => onStatusTabChange(tab.value)}
    >
      <Text style={[styles.chipText, activeStatusTab === tab.value && styles.chipTextActive]}>
        {tab.label} {tab.count !== undefined ? `(${tab.count})` : ''}
      </Text>
    </AppPressable>
  ), [activeStatusTab, onStatusTabChange]);

  const renderSkeleton = useCallback(() => <SkeletonCard />, []);

  return (
    <View style={styles.container}>
      <AppHeader 
        title={title} 
        showBack={false} 
        rightIcon={rightHeaderIcon}
        onRightPress={onRightHeaderPress}
        isDashboard={isDashboard}
        unreadCount={unreadCount}
      />

      {/* Search + filters */}
      <View style={styles.headerArea}>
        <View style={[styles.searchContainer, isSearchFocused && styles.searchFocused]}>
          <Search size={16} color={isSearchFocused ? colors.primary : colors.textMuted} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by code, name, or phone…"
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={onSearchQueryChange}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <AppPressable
              style={styles.clearSearchBtn}
              onPress={() => onSearchQueryChange('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <X size={16} color={colors.textMuted} />
            </AppPressable>
          )}
        </View>

        {/* Priority chips */}
        {showPriorityFilter && priorityTabs && activePriorityTab && onPriorityTabChange && (
          <View style={styles.chipsRowWrap}>
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipsScroll}
              contentContainerStyle={styles.chipsContent}
              data={priorityTabs}
              keyExtractor={tab => tab.value}
              renderItem={renderPriorityTab}
            />
            <LinearGradient
              colors={['rgba(255,255,255,0)', colors.surface]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              pointerEvents="none"
              style={styles.rightEdgeMask}
            />
          </View>
        )}

        {/* Status chips */}
        <View style={styles.chipsRowWrap}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipsScroll}
            contentContainerStyle={styles.chipsContent}
            data={statusTabs}
            keyExtractor={tab => tab.value}
            renderItem={renderStatusTab}
          />
          <LinearGradient
            colors={['rgba(255,255,255,0)', colors.surface]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            pointerEvents="none"
            style={styles.rightEdgeMask}
          />
        </View>
      </View>

      {loading && !refreshing ? (
        <FlatList
          data={[0, 1, 2, 3]}
          keyExtractor={i => i.toString()}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
          renderItem={renderSkeleton}
        />
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={item => item.id}
          extraData={`${activeStatusTab}|${activePriorityTab ?? ''}|${searchQuery}`}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          initialNumToRender={8}
          maxToRenderPerBatch={5}
          windowSize={11}
          getItemLayout={undefined}
          ListEmptyComponent={
            <EmptyState
              icon={Inbox}
              heading={emptyStateHeading}
              subtext={emptyStateSubtext}
            />
          }
          renderItem={renderJobItem}
          ListFooterComponent={
            onLoadMore && hasMore ? (
              <View style={styles.loadMoreContainer}>
                {loadingMore ? (
                  <ActivityIndicator size="small" color={colors.textMuted} />
                ) : (
                  <AppPressable style={styles.loadMoreBtn} onPress={onLoadMore}>
                    <Text style={styles.loadMoreText}>Load More</Text>
                  </AppPressable>
                )}
              </View>
            ) : null
          }
        />
      )}

      <BottomSheet
        visible={!!deliverConfirm}
        onClose={() => !deliverSaving && setDeliverConfirm(null)}
      >
        {deliverConfirm && (
          <View>
            <Text style={{ ...typography.h2, marginBottom: spacing.sm }}>
              Mark as Delivered
            </Text>
            <Text style={{ ...typography.body, color: colors.textSecondary, marginBottom: spacing.md }}>
              Confirm marking <Text style={{ ...typography.bodyBold, color: colors.textPrimary }}>{deliverConfirm.job.job_code}</Text> ({deliverConfirm.job.customer_name}) as Delivered?
            </Text>

            {deliverConfirm.pendingBalance > 0 && (
              <View style={styles.warningBox}>
                <AlertTriangle size={18} color={colors.statusUrgentFg} />
                <Text style={styles.warningText}>
                  Payment Pending: {formatCurrency(deliverConfirm.pendingBalance)} is still due for this job. You may still proceed with delivery.
                </Text>
              </View>
            )}

            {deliverConfirm.pendingBalance <= 0 &&
              !deliverConfirm.hasInvoice &&
              deliverConfirm.job.status !== 'Not Repairable' &&
              deliverConfirm.job.status !== 'Cancelled' && (
                <View style={styles.warningBox}>
                  <AlertTriangle size={18} color={colors.statusWaitingFg} />
                  <Text style={[styles.warningText, { color: colors.statusWaitingFg }]}>
                    No invoice has been generated yet for this job. You may still proceed with delivery.
                  </Text>
                </View>
              )}

            <View style={{ flexDirection: 'row', gap: spacing.md, marginTop: spacing.md }}>
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => setDeliverConfirm(null)}
                disabled={deliverSaving}
                style={{ flex: 1 }}
              />
              <Button
                label="Confirm Delivered"
                onPress={handleConfirmDeliver}
                loading={deliverSaving}
                disabled={deliverSaving}
                style={{ flex: 1.4, backgroundColor: colors.success }}
              />
            </View>
          </View>
        )}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerArea: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.base,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderColor: colors.borderSubtle,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    height: 44,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  searchFocused: {
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  searchIcon: {
    marginLeft: spacing.md,
    marginRight: spacing.sm,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.textPrimary,
    height: '100%',
  },
  clearSearchBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterTitle: {
    ...typography.label,
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
  chipsRowWrap: {
    position: 'relative',
  },
  chipsScroll: {
    marginBottom: spacing.sm,
  },
  chipsContent: {
    gap: spacing.sm,
    paddingRight: spacing.xxl,
  },
  rightEdgeMask: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: spacing.sm,
    width: 28,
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
  listContent: {
    padding: spacing.lg,
  },
  loadMoreContainer: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  loadMoreBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: spacing.sm,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundAlt,
  },
  loadMoreText: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.statusUrgentBg,
    borderWidth: 1,
    borderColor: colors.statusUrgentBorder,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  warningText: {
    ...typography.caption,
    color: colors.statusUrgentFg,
    flex: 1,
    fontWeight: '600',
  },
});
