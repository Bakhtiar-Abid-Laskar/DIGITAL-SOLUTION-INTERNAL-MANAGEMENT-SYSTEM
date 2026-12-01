import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';
import { Job } from '../../types/job';
import { useDebounceValue, getStartOfTodayIST } from '@repairshop/shared';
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
  const [activeTab, setActiveTab] = useState(route.params?.filter || 'All');

  // Status Tab Counts
  const [counts, setCounts] = useState<{ [key: string]: number }>({
    All: 0,
    Received: 0,
    'In Progress': 0,
    'Waiting for Materials': 0,
    Completed: 0,
    'Not Repairable': 0,
    Delivered: 0,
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
          Completed: Number(countsObj['Completed']) || 0,
          'Not Repairable': Number(countsObj['Not Repairable']) || 0,
          Delivered: Number(countsObj['Delivered']) || 0,
          Urgent: Number((data as any).urgent) || 0,
        });
        return;
      }
    } catch (err) {
      console.warn('RPC get_job_status_counts unavailable, using fallback:', err);
      try {
        const [allRes, recRes, progRes, waitRes, compRes, notRepRes, delivRes, urgRes] = await Promise.all([
          supabase.from('jobs').select('id', { count: 'exact', head: true }),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Received'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'In Progress'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Waiting for Materials'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Completed'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Not Repairable'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'Delivered'),
          supabase.from('jobs').select('id', { count: 'exact', head: true }).eq('priority', 'Urgent').not('status', 'in', '("Completed","Not Repairable","Delivered","Cancelled")'),
        ]);

        setCounts({
          All: allRes.count || 0,
          Received: recRes.count || 0,
          'In Progress': progRes.count || 0,
          'Waiting for Materials': waitRes.count || 0,
          Completed: compRes.count || 0,
          'Not Repairable': notRepRes.count || 0,
          Delivered: delivRes.count || 0,
          Urgent: urgRes.count || 0,
        });
      } catch (fallbackErr) {
        console.error('Error fetching status tab counts:', fallbackErr);
      }
    }
  };

  const fetchJobs = async (pageNum = 0, replace = true, cancelled = false) => {
    try {
      // 1. Build server-side filtered query
      let query = supabase
        .from('jobs')
        .select('*, technician:technician_id(name)');

      // Apply server-side tab filter (strictly Asia/Kolkata IST)
      const startOfToday = getStartOfTodayIST();
      if (activeTab === 'Today') {
        query = query.gte('created_at', startOfToday);
      } else if (activeTab === 'Completed Today') {
        query = query.eq('status', 'Completed').gte('completed_at', startOfToday);
      } else if (activeTab === 'Urgent') {
        query = query.eq('priority', 'Urgent').not('status', 'in', '("Completed","Not Repairable","Delivered","Cancelled")');
      } else if (activeTab !== 'All') {
        query = query.eq('status', activeTab);
      }

      // Apply server-side search query
      const trimmedQuery = debouncedSearchQuery.trim();
      if (trimmedQuery) {
        query = query.or(
          `job_code.ilike.%${trimmedQuery}%,customer_name.ilike.%${trimmedQuery}%,customer_contact.ilike.%${trimmedQuery}%,reported_issue.ilike.%${trimmedQuery}%,remarks.ilike.%${trimmedQuery}%,work_notes.ilike.%${trimmedQuery}%`
        );
      }

      const from = pageNum * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to);

      const [jobsRes] = await Promise.all([query, fetchTabCounts()]);

      if (cancelled) return;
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
      if (cancelled) return;
      console.error('Error fetching jobs:', error);
    } finally {
      if (!cancelled) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  };

  useRealtimeSubscription('jobs', () => {
    setPage(0);
    fetchJobs(0, true);
  });

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      if (route.params?.filter) {
        setActiveTab(route.params.filter);
        navigation.setParams({ filter: undefined });
      }
      setPage(0);
      fetchJobs(0, true, cancelled);
      return () => { cancelled = true; };
    }, [route.params?.filter, activeTab, debouncedSearchQuery])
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
    { label: 'Completed', value: 'Completed', count: counts['Completed'] },
    { label: 'Not Repairable', value: 'Not Repairable', count: counts['Not Repairable'] },
    { label: 'Delivered', value: 'Delivered', count: counts['Delivered'] },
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
      onStatusTabChange={setActiveTab}
      searchQuery={searchQuery}
      onSearchQueryChange={setSearchQuery}
      showPriorityFilter={false}
      canMarkDelivered
      onJobDelivered={onRefresh}
    />
  );
}
