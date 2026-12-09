import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';
import { Job } from '../../types/job';
import {
  useDebounceValue,
  getStartOfTodayIST,
  OPEN_JOB_STATUSES,
  normalizeJobTabFilter,
  buildSafeOrIlikeClause,
} from '@repairshop/shared';
import JobList, { TabDefinition } from '../../components/jobs/JobList';
import { useRealtimeSubscription } from '../../hooks/useRealtimeSubscription';

export default function JobListScreen() {
  const navigation = useNavigation<any>();
  const channelName = useRef(`joblist-jobs-${Date.now()}`).current;
  const route = useRoute<any>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const PAGE_SIZE = 20;

  const [jobs, setJobs] = useState<(Job & { technician_name?: string })[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);
  const [activeTab, setActiveTab] = useState(normalizeJobTabFilter(route.params?.filter));
  const requestSeqRef = useRef(0);
  const fetchingMoreRef = useRef(false);

  // Status Tab Counts
  const [counts, setCounts] = useState<{ [key: string]: number }>({
    All: 0,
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

  const fetchTabCounts = async () => {
    try {
      const { data, error } = await supabase.rpc('get_job_status_counts');
      if (error) throw error;
      if (data) {
        const countsObj = (data as any).counts || {};
        setCounts({
          All: Number((data as any).total) || 0,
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

        setCounts({
          All: allRes.count || 0,
          Received: recRes.count || 0,
          'In Progress': progRes.count || 0,
          'Waiting for Materials': waitRes.count || 0,
          'Delay for Customer Response': delayRes.count || 0,
          Other: otherRes.count || 0,
          Completed: compRes.count || 0,
          'Not Repairable': notRepRes.count || 0,
          Delivered: delivRes.count || 0,
          Cancelled: cancRes.count || 0,
          Urgent: urgRes.count || 0,
        });
      } catch (fallbackErr) {
        console.error('Error fetching status tab counts:', fallbackErr);
      }
    }
  };

  const fetchJobs = async (pageNum = 0, replace = true) => {
    if (!replace && fetchingMoreRef.current) return;
    if (!replace) fetchingMoreRef.current = true;
    const reqId = replace ? ++requestSeqRef.current : requestSeqRef.current;

    try {
      // 1. Build server-side filtered query
      let query = supabase
        .from('jobs')
        .select('*, technician:technician_id(name)');

      const currentTab = normalizeJobTabFilter(activeTab);

      // Apply server-side tab filter (strictly Asia/Kolkata IST)
      const startOfToday = getStartOfTodayIST();
      if (currentTab === 'Today') {
        query = query.gte('created_at', startOfToday);
      } else if (route.params?.filter === 'Completed Today') {
        query = query.eq('status', 'Completed').gte('completed_at', startOfToday);
      } else if (currentTab === 'Urgent') {
        query = query.eq('priority', 'Urgent').in('status', [...OPEN_JOB_STATUSES]);
      } else if (currentTab !== 'All') {
        query = query.eq('status', currentTab);
      }

      // Apply server-side search query (escaped LIKE + phone digit variants)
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
      query = query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to);

      const [jobsRes] = await Promise.all([query, fetchTabCounts()]);

      if (reqId !== requestSeqRef.current) return;
      if (jobsRes.error) throw jobsRes.error;

      if (jobsRes.data) {
        const rows = jobsRes.data.map((job: any) => ({
          ...job,
          technician_name: job.technician?.name || 'Unassigned',
        }));
        if (replace) {
          setJobs(rows);
        } else {
          setJobs(prev => {
            const seen = new Set(prev.map(j => j.id));
            const newRows = rows.filter((j: any) => !seen.has(j.id));
            return [...prev, ...newRows];
          });
        }
        setHasMore(rows.length === PAGE_SIZE);
      }
    } catch (error) {
      if (reqId !== requestSeqRef.current) return;
      console.error('Error fetching jobs:', error);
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
    if (route.params?.filter) {
      setActiveTab(normalizeJobTabFilter(route.params.filter));
      setPage(0);
      navigation.setParams({ filter: undefined });
    }
  }, [route.params?.filter, navigation]);

  useRealtimeSubscription('jobs', () => {
    setPage(0);
    fetchJobs(0, true);
  });

  useFocusEffect(
    useCallback(() => {
      setPage(0);
      fetchJobs(0, true);
    }, [activeTab, debouncedSearchQuery])
  );

  const onRefresh = () => {
    setRefreshing(true);
    setPage(0);
    fetchJobs(0, true);
  };

  const onLoadMore = () => {
    if (!hasMore || loadingMore || loading) return;
    const nextPage = page + 1;
    setPage(nextPage);
    setLoadingMore(true);
    fetchJobs(nextPage, false);
  };

  const statusTabs: TabDefinition[] = [
    { label: 'All', value: 'All', count: counts['All'] },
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
    <JobList
      title="Jobs"
      jobs={jobs}
      loading={loading}
      refreshing={refreshing}
      onRefresh={onRefresh}
      onLoadMore={onLoadMore}
      loadingMore={loadingMore}
      hasMore={hasMore}
      onJobPress={(jobId) => navigation.navigate('JobDetail', { jobId })}
      statusTabs={statusTabs}
      activeStatusTab={activeTab}
      onStatusTabChange={(tab) => { setPage(0); setActiveTab(normalizeJobTabFilter(tab)); }}
      searchQuery={searchQuery}
      onSearchQueryChange={(q) => { setPage(0); setSearchQuery(q); }}
      showPriorityFilter={false}
      canMarkDelivered
      onJobDelivered={onRefresh}
    />
  );
}
