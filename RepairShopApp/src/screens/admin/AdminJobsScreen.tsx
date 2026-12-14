import React, { useState, useCallback, useRef, useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';
import { Job } from '../../types/job';
import {
  useDebounceValue,
  OPEN_JOB_STATUSES,
  normalizeJobTabFilter,
  buildSafeOrIlikeClause,
} from '@repairshop/shared';
import JobList, { TabDefinition } from '../../components/jobs/JobList';
import { AppPressable } from '../../components/common/AppPressable';
import { useRealtimeSubscription } from '../../hooks/useRealtimeSubscription';
import { colors, radius, spacing, typography } from '../../tokens';

const PAGE_SIZE = 20;

export default function AdminJobsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [jobs, setJobs] = useState<(Job & { technician_name?: string })[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);
  const [activeTab, setActiveTab] = useState(normalizeJobTabFilter(route.params?.filter));
  const [technicianFilter, setTechnicianFilter] = useState<string | null>(route.params?.technicianId || null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  // Status counts — server-side, not derived from loaded page
  const [counts, setCounts] = useState<Record<string, number>>({
    All: 0,
    Active: 0,
    Received: 0,
    'In Progress': 0,
    'Waiting for Materials': 0,
    'Delay for Customer Response': 0,
    Other: 0,
    Completed: 0,
    'Not Repairable': 0,
    Delivered: 0,
    Cancelled: 0,
    Urgent: 0,
  });

  // Prevent concurrent load-more calls & stale replace responses
  const requestSeqRef = useRef(0);
  const fetchingMoreRef = useRef(false);

  // ── Server-side count queries (consolidated RPC with fallback) ──
  const fetchTabCounts = async () => {
    try {
      const { data, error } = await supabase.rpc('get_job_status_counts');
      if (error) throw error;
      if (data) {
        const countsObj = (data as any).counts || {};
        const activeTotal = OPEN_JOB_STATUSES.reduce((sum, s) => sum + (Number(countsObj[s]) || 0), 0);
        setCounts({
          All: Number((data as any).total) || 0,
          Active: activeTotal,
          Received: Number(countsObj['Received']) || 0,
          'In Progress': Number(countsObj['In Progress']) || 0,
          'Waiting for Materials': Number(countsObj['Waiting for Materials']) || 0,
          'Delay for Customer Response': Number(countsObj['Delay for Customer Response']) || 0,
          Other: Number(countsObj['Other']) || 0,
          Completed: Number(countsObj['Completed']) || 0,
          'Not Repairable': Number(countsObj['Not Repairable']) || 0,
          Delivered: Number(countsObj['Delivered']) || 0,
          Cancelled: Number(countsObj['Cancelled']) || 0,
          Urgent: Number((data as any).urgent) || 0,
        });
        return;
      }
    } catch (err) {
      console.warn('RPC get_job_status_counts unavailable, using fallback:', err);
      try {
        const [allRes, recRes, progRes, waitRes, delayRes, otherRes, compRes, notRepRes, delivRes, cancRes, urgRes] = await Promise.all([
          supabase.from('jobs').select('id', { count: 'exact', head: true }),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Received'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'In Progress'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Waiting for Materials'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Delay for Customer Response'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Other'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Completed'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Not Repairable'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Delivered'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Cancelled'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('priority', 'Urgent').in('status', [...OPEN_JOB_STATUSES]),
        ]);

        const activeTotal =
          (recRes.count ?? 0) +
          (progRes.count ?? 0) +
          (waitRes.count ?? 0) +
          (delayRes.count ?? 0) +
          (otherRes.count ?? 0);

        setCounts({
          All: allRes.count ?? 0,
          Active: activeTotal,
          Received: recRes.count ?? 0,
          'In Progress': progRes.count ?? 0,
          'Waiting for Materials': waitRes.count ?? 0,
          'Delay for Customer Response': delayRes.count ?? 0,
          Other: otherRes.count ?? 0,
          Completed: compRes.count ?? 0,
          'Not Repairable': notRepRes.count ?? 0,
          Delivered: delivRes.count ?? 0,
          Cancelled: cancRes.count ?? 0,
          Urgent: urgRes.count ?? 0,
        });
      } catch (fallbackErr) {
        console.error('Error fetching admin job tab counts:', fallbackErr);
      }
    }
  };

  // ── Paginated job fetch ──
  const fetchJobs = async (pageNum: number, replace: boolean) => {
    if (!replace && fetchingMoreRef.current) return;
    if (!replace) fetchingMoreRef.current = true;
    const reqId = replace ? ++requestSeqRef.current : requestSeqRef.current;

    try {
      let query = supabase
        .from('jobs')
        .select('*, technician:technician_id(name)')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });

      const currentTab = normalizeJobTabFilter(activeTab);

      // Server-side status filter
      if (currentTab === 'Active') {
        query = query.in('status', [...OPEN_JOB_STATUSES]);
      } else if (currentTab === 'Urgent') {
        query = query.eq('priority', 'Urgent').in('status', [...OPEN_JOB_STATUSES]);
      } else if (currentTab !== 'All') {
        query = query.eq('status', currentTab);
      }

      if (technicianFilter) {
        const { data: assignedRows, error: assignErr } = await supabase
          .from('job_technicians')
          .select('job_id')
          .eq('technician_id', technicianFilter)
          .is('removed_at', null);
        if (assignErr) throw assignErr;

        const assignedIds = Array.from(
          new Set((assignedRows || []).map((r: { job_id: string }) => r.job_id).filter(Boolean))
        );
        if (assignedIds.length > 0) {
          query = query.or(`technician_id.eq.${technicianFilter},id.in.(${assignedIds.join(',')})`);
        } else {
          query = query.eq('technician_id', technicianFilter);
        }
      }

      // Server-side search filter (escaped LIKE + phone digit variants)
      const searchClause = buildSafeOrIlikeClause(
        ['job_code', 'customer_name', 'reported_issue', 'remarks', 'work_notes'],
        debouncedSearchQuery,
        ['customer_contact']
      );
      if (searchClause) {
        query = query.or(searchClause);
      }

      const from = pageNum * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.range(from, to);

      const { data, error } = await query;
      if (error) throw error;
      if (reqId !== requestSeqRef.current) return;

      const mapped = (data || []).map((j: any) => ({
        ...j,
        technician_name: j.technician?.name,
      }));

      if (replace) {
        setJobs(mapped);
      } else {
        setJobs(prev => {
          const seen = new Set(prev.map(j => j.id));
          return [...prev, ...mapped.filter(j => !seen.has(j.id))];
        });
      }

      // If we got fewer items than PAGE_SIZE, there are no more pages
      setHasMore(mapped.length === PAGE_SIZE);
    } catch (err) {
      console.error('Error fetching admin jobs:', err);
    } finally {
      if (!replace) fetchingMoreRef.current = false;
      if (reqId === requestSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    const nextFilter = route.params?.filter;
    const nextTechId = route.params?.technicianId;
    if (nextFilter !== undefined || nextTechId !== undefined) {
      if (nextFilter !== undefined) {
        setActiveTab(normalizeJobTabFilter(nextFilter));
      }
      if (nextTechId !== undefined) {
        setTechnicianFilter(nextTechId || null);
      }
      setPage(0);
      navigation.setParams({ filter: undefined, technicianId: undefined });
    }
  }, [route.params?.filter, route.params?.technicianId, navigation]);

  // ── Realtime updates on jobs table ──
  useRealtimeSubscription('jobs', () => {
    setPage(0);
    fetchTabCounts();
    fetchJobs(0, true);
  });

  // ── Initial load / focus refresh ──
  useFocusEffect(
    useCallback(() => {
      setPage(0);
      setLoading(true);
      fetchTabCounts();
      fetchJobs(0, true);
    }, [activeTab, debouncedSearchQuery, technicianFilter])
  );

  // ── Pull-to-refresh ──
  const onRefresh = () => {
    setRefreshing(true);
    setPage(0);
    fetchTabCounts();
    fetchJobs(0, true);
  };

  // ── Load more (append next page) ──
  const onLoadMore = () => {
    if (!hasMore || loadingMore || loading) return;
    const nextPage = page + 1;
    setPage(nextPage);
    setLoadingMore(true);
    fetchJobs(nextPage, false);
  };

  // ── Tab change: reset to page 0, replace list ──
  const handleTabChange = (tab: string) => {
    setPage(0);
    setActiveTab(normalizeJobTabFilter(tab));
  };

  // ── Search change: reset to page 0, replace list ──
  const handleSearchChange = (q: string) => {
    setPage(0);
    setSearchQuery(q);
  };

  const statusTabs: TabDefinition[] = [
    { label: 'All', value: 'All', count: counts['All'] },
    { label: 'Active', value: 'Active', count: counts['Active'] },
    { label: 'Received', value: 'Received', count: counts['Received'] },
    { label: 'In Progress', value: 'In Progress', count: counts['In Progress'] },
    { label: 'Waiting', value: 'Waiting for Materials', count: counts['Waiting for Materials'] },
    { label: 'Customer Delay', value: 'Delay for Customer Response', count: counts['Delay for Customer Response'] },
    { label: 'Other', value: 'Other', count: counts['Other'] },
    { label: 'Completed', value: 'Completed', count: counts['Completed'] },
    { label: 'Not Repairable', value: 'Not Repairable', count: counts['Not Repairable'] },
    { label: 'Delivered', value: 'Delivered', count: counts['Delivered'] },
    { label: 'Cancelled', value: 'Cancelled', count: counts['Cancelled'] },
    { label: 'Urgent', value: 'Urgent', count: counts['Urgent'] },
  ];

  return (
    <View style={adminJobsStyles.container}>
      {technicianFilter ? (
        <View style={adminJobsStyles.techBanner}>
          <Text style={adminJobsStyles.techBannerText} numberOfLines={1}>
            Filtered by assigned technician
          </Text>
          <AppPressable
            onPress={() => {
              setTechnicianFilter(null);
              setPage(0);
            }}
            accessibilityRole="button"
            accessibilityLabel="Clear technician filter"
            style={adminJobsStyles.techBannerBtn}
          >
            <Text style={adminJobsStyles.techBannerBtnText}>Clear</Text>
          </AppPressable>
        </View>
      ) : null}
      <JobList
        title="All Jobs"
        jobs={jobs}
        loading={loading}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onJobPress={(jobId) => navigation.navigate('AdminJobDetail', { jobId })}
        statusTabs={statusTabs}
        activeStatusTab={activeTab}
        onStatusTabChange={handleTabChange}
        searchQuery={searchQuery}
        onSearchQueryChange={handleSearchChange}
        showPriorityFilter={false}
        isDashboard={false}
        onLoadMore={onLoadMore}
        loadingMore={loadingMore}
        hasMore={hasMore}
        canMarkDelivered
        onJobDelivered={onRefresh}
      />
    </View>
  );
}

const adminJobsStyles = StyleSheet.create({
  container: { flex: 1 },
  techBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.tintBlue,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderBlueTint,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  techBannerText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '600',
    flex: 1,
  },
  techBannerBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderBlueTint,
  },
  techBannerBtnText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
  },
});
