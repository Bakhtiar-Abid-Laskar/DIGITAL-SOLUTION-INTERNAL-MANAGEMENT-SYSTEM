import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';
import { Job } from '../../types/job';
import { useAuth } from '../../context/AuthContext';
import {
  useDebounceValue,
  getStartOfTodayIST,
  OPEN_JOB_STATUSES,
  normalizeJobTabFilter,
  buildSafeOrIlikeClause,
} from '@repairshop/shared';
import JobList, { TabDefinition } from '../../components/jobs/JobList';
import { useRealtimeSubscription } from '../../hooks/useRealtimeSubscription';

const PAGE_SIZE = 20;

export default function MyJobsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  
  // Use a unique channel name based on user ID
  const channelName = useRef(`tech-jobs-${user?.id || Date.now()}`).current;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const [jobs, setJobs] = useState<Job[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounceValue(searchQuery, 300);
  const [activeTab, setActiveTab] = useState(normalizeJobTabFilter(route.params?.filter));
  const [unreadCount, setUnreadCount] = useState(0);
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
    if (!user) return;
    try {
      const [countsRes, unreadRes] = await Promise.all([
        supabase.rpc('get_job_status_counts', { p_technician_id: user.id }),
        supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_user_id', user.id),
      ]);

      if (!countsRes.error && countsRes.data) {
        const data = countsRes.data as any;
        const countsObj = data.counts || {};
        setCounts({
          All: Number(data.total) || 0,
          Received: Number(countsObj['Received']) || 0,
          'In Progress': Number(countsObj['In Progress']) || 0,
          'Waiting for Materials': Number(countsObj['Waiting for Materials']) || 0,
          'Delay for Customer Response': Number(countsObj['Delay for Customer Response']) || 0,
          Other: Number(countsObj['Other']) || 0,
          Completed: Number(countsObj['Completed']) || 0,
          'Not Repairable': Number(countsObj['Not Repairable']) || 0,
          Delivered: Number(countsObj['Delivered']) || 0,
          Cancelled: Number(countsObj['Cancelled']) || 0,
          Urgent: Number(data.urgent) || 0,
        });
        setUnreadCount(unreadRes.count ?? 0);
        return;
      }
      throw countsRes.error || new Error('RPC returned empty');
    } catch (err) {
      console.warn('RPC get_job_status_counts fallback for technician:', err);
      try {
        const [allRes, recRes, progRes, waitRes, delayRes, otherRes, compRes, notRepRes, delivRes, cancRes, unreadRes, urgRes] = await Promise.all([
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null),
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null).eq('status', 'Received'),
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null).eq('status', 'In Progress'),
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null).eq('status', 'Waiting for Materials'),
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null).eq('status', 'Delay for Customer Response'),
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null).eq('status', 'Other'),
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null).eq('status', 'Completed'),
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null).eq('status', 'Not Repairable'),
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null).eq('status', 'Delivered'),
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null).eq('status', 'Cancelled'),
          supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_user_id', user.id),
          supabase.from('jobs').select('id, job_technicians!inner(technician_id, removed_at)', { count: 'exact', head: true }).eq('job_technicians.technician_id', user.id).is('job_technicians.removed_at', null).eq('priority', 'Urgent').in('status', [...OPEN_JOB_STATUSES]),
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
        setUnreadCount(unreadRes.count ?? 0);
      } catch (fallbackErr) {
        console.error('Error fetching technician tab counts:', fallbackErr);
      }
    }
  };

  const fetchJobs = async (pageNum = 0, replace = true) => {
    if (!user) return;
    if (!replace && fetchingMoreRef.current) return;
    if (!replace) fetchingMoreRef.current = true;
    const reqId = replace ? ++requestSeqRef.current : requestSeqRef.current;

    try {
      let query = supabase
        .from('jobs')
        .select('*, customer:customers(id, name, phone, email, address), job_technicians!inner(technician_id, removed_at)')
        .eq('job_technicians.technician_id', user.id)
        .is('job_technicians.removed_at', null);

      const currentTab = normalizeJobTabFilter(activeTab);

      // Apply server-side tab filter (strictly Asia/Kolkata IST)
      const startOfToday = getStartOfTodayIST();
      if (currentTab === 'Today') {
        query = query.gte('created_at', startOfToday);
      } else if (currentTab === 'Completed Today') {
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
        if (replace) {
          setJobs(jobsRes.data);
        } else {
          setJobs(prev => {
            const seen = new Set(prev.map(j => j.id));
            const newJobs = jobsRes.data.filter((j: any) => !seen.has(j.id));
            return [...prev, ...newJobs];
          });
        }
        setHasMore(jobsRes.data.length === PAGE_SIZE);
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
  }, user ? `technician_id=eq.${user.id}` : undefined);

  useRealtimeSubscription('job_technicians', () => {
    setPage(0);
    fetchJobs(0, true);
  }, user ? `technician_id=eq.${user.id}` : undefined);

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

  const handleJobPress = (jobId: string) => {
    navigation.navigate('UpdateWork', { jobId });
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
      title="My Assigned Jobs"
      jobs={jobs}
      loading={loading}
      refreshing={refreshing}
      onRefresh={onRefresh}
      onLoadMore={onLoadMore}
      loadingMore={loadingMore}
      hasMore={hasMore}
      onJobPress={handleJobPress}
      statusTabs={statusTabs}
      activeStatusTab={activeTab}
      onStatusTabChange={(tab) => { setPage(0); setActiveTab(normalizeJobTabFilter(tab)); }}
      searchQuery={searchQuery}
      onSearchQueryChange={(q) => { setPage(0); setSearchQuery(q); }}
      showPriorityFilter={false}
      isDashboard={false}
    />
  );
}

