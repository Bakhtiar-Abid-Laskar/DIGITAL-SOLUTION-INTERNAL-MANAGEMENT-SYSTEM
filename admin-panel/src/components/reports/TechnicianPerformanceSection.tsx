'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  MessageSquare,
  Star,
} from 'lucide-react';
import {
  MIN_RANKING_REVIEWS,
  TechnicianPerformanceRow,
  TechnicianPerformanceSummary,
  selectTopTechnician,
} from '@repairshop/shared';
import { supabase } from '@/lib/supabase';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/Card';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DataTable, DataTableColumn } from '@/components/common/DataTable';
import { DataTableSkeleton } from '@/components/common/Skeleton';

interface StatsRpcPayload {
  summary?: TechnicianPerformanceSummary;
  technicians?: TechnicianPerformanceRow[];
}

export function TechnicianPerformanceSection({ compact = false }: { compact?: boolean }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<TechnicianPerformanceSummary | null>(null);
  const [rows, setRows] = useState<TechnicianPerformanceRow[]>([]);

  const fetchStats = useCallback(async () => {
    const { data, error: rpcErr } = await supabase.rpc('get_technician_performance_stats', {
      p_technician_id: null,
      p_min_reviews: MIN_RANKING_REVIEWS,
    });
    if (rpcErr) throw new Error(rpcErr.message);
    return (data || {}) as StatsRpcPayload;
  }, []);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const parsed = await fetchStats();
      setSummary(parsed.summary || null);
      setRows(Array.isArray(parsed.technicians) ? parsed.technicians : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load technician performance.');
    } finally {
      setLoading(false);
    }
  }, [fetchStats]);

  useEffect(() => {
    let active = true;
    fetchStats()
      .then((parsed) => {
        if (!active) return;
        setSummary(parsed.summary || null);
        setRows(Array.isArray(parsed.technicians) ? parsed.technicians : []);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load technician performance.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchStats]);

  const minReviews = summary?.min_reviews_threshold || MIN_RANKING_REVIEWS;
  const topTech = selectTopTechnician(rows, minReviews);
  const visibleRows = compact ? rows.slice(0, 5) : rows;

  if (loading) {
    return <DataTableSkeleton rows={compact ? 4 : 6} cols={5} hasFilterBar={false} />;
  }

  if (error) {
    return (
      <Card noAccentLine>
        <CardContent className="p-4">
          <ErrorState message={error} onRetry={loadStats} />
        </CardContent>
      </Card>
    );
  }

  const leaderboardColumns: DataTableColumn<TechnicianPerformanceRow>[] = [
    {
      key: 'name',
      header: 'Technician',
      width: 'w-[28%]',
      cell: (row) => {
        const qualified = row.feedback_count >= minReviews;
        return (
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="font-semibold text-admin-text-primary truncate" title={row.name}>
              {row.name}
            </span>
            {topTech?.technician_id === row.technician_id && <Badge variant="success">Top</Badge>}
            {!qualified && row.feedback_count > 0 && <Badge variant="neutral">Under {minReviews}</Badge>}
          </div>
        );
      },
    },
    {
      key: 'jobs',
      header: 'Jobs',
      width: 'w-[11%]',
      align: 'right',
      hideBelow: 'lg',
      cell: (row) => <span className="font-mono text-admin-text-secondary">{row.completed_jobs}</span>,
    },
    {
      key: 'reviews',
      header: 'Reviews',
      width: 'w-[11%]',
      align: 'right',
      cell: (row) => <span className="font-mono text-admin-text-secondary">{row.feedback_count}</span>,
    },
    {
      key: 'avg_rating',
      header: 'Avg Rating',
      width: 'w-[14%]',
      align: 'right',
      cell: (row) => (
        <span className="font-semibold text-admin-text-primary">
          {row.feedback_count > 0 ? `${row.avg_technician_rating.toFixed(2)} ★` : '—'}
        </span>
      ),
    },
    {
      key: 'score',
      header: 'Score',
      width: 'w-[12%]',
      align: 'right',
      cell: (row) => (
        <span className="font-bold text-admin-text-primary font-mono">
          {row.feedback_count > 0 ? `${row.performance_score.toFixed(1)}%` : '—'}
        </span>
      ),
    },
    {
      key: 'low_ratings',
      header: 'Low (1-2★)',
      width: 'w-[11%]',
      align: 'right',
      hideBelow: 'xl',
      cell: (row) =>
        row.low_rating_count > 0 ? (
          <span className="text-red-600 font-semibold font-mono">{row.low_rating_count}</span>
        ) : (
          <span className="text-admin-text-muted font-mono">0</span>
        ),
    },
    {
      key: 'actions',
      header: 'Actions',
      width: 'w-[15%]',
      align: 'right',
      cell: (row) => (
        <Link
          href={`/reports/technicians/${row.technician_id}`}
          className="inline-flex items-center gap-1 rounded-md border border-admin-border px-2 py-1 text-xs font-semibold text-admin-text-primary hover:bg-admin-bg-subtle transition-colors"
        >
          Details
          <ArrowRight size={12} />
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <Card noAccentLine className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase text-admin-text-muted">Avg Rating</p>
              <p className="mt-1.5 text-2xl font-bold text-admin-text-primary">
                {summary ? summary.avg_technician_rating.toFixed(2) : '0.00'}
                <span className="text-sm font-medium text-admin-text-muted"> / 5</span>
              </p>
              <p className="mt-0.5 text-xs text-admin-text-secondary">
                Score{' '}
                {summary
                  ? Math.round((summary.avg_technician_rating / 5) * 1000) / 10
                  : 0}
                %
              </p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Star size={18} />
            </span>
          </div>
        </Card>

        <Card noAccentLine className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase text-admin-text-muted">Total Reviews</p>
              <p className="mt-1.5 text-2xl font-bold text-admin-text-primary">
                {summary?.total_reviews ?? 0}
              </p>
              <p className="mt-0.5 text-xs text-admin-text-secondary">
                {summary?.requests_submitted ?? 0} responses received
              </p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <MessageSquare size={18} />
            </span>
          </div>
        </Card>

        <Card noAccentLine className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase text-admin-text-muted">
                Top Technician
              </p>
              <p className="mt-1.5 text-base font-bold text-admin-text-primary truncate">
                {topTech ? topTech.name : 'Pending'}
              </p>
              <p className="mt-0.5 text-xs text-admin-text-secondary truncate">
                {topTech
                  ? `${topTech.avg_technician_rating.toFixed(2)}★ · ${topTech.feedback_count} reviews`
                  : `Requires min ${minReviews} reviews`}
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Award size={18} />
            </span>
          </div>
        </Card>

        <Card noAccentLine className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase text-admin-text-muted">Low Ratings</p>
              <p
                className={`mt-1.5 text-2xl font-bold ${
                  (summary?.low_ratings_count ?? 0) > 0
                    ? 'text-red-600'
                    : 'text-admin-text-primary'
                }`}
              >
                {summary?.low_ratings_count ?? 0}
              </p>
              <p className="mt-0.5 text-xs text-admin-text-secondary">1 or 2 star ratings</p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600">
              <AlertTriangle size={18} />
            </span>
          </div>
        </Card>

        <Card noAccentLine className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase text-admin-text-muted">
                Completion Rate
              </p>
              <p className="mt-1.5 text-2xl font-bold text-admin-text-primary">
                {summary ? summary.completion_rate.toFixed(1) : '0.0'}%
              </p>
              <p className="mt-0.5 text-xs text-admin-text-secondary">
                {summary?.requests_submitted ?? 0} of {summary?.requests_sent ?? 0} sent
              </p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
              <CheckCircle2 size={18} />
            </span>
          </div>
        </Card>
      </div>

      {/* Leaderboard Table */}
      <Card noAccentLine>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-admin-border pb-3">
          <div>
            <CardTitle className="text-base font-semibold">
              Technician Performance Leaderboard
            </CardTitle>
            <p className="text-xs text-admin-text-muted mt-0.5">
              Top ranking requires at least {minReviews} submitted reviews. Score = (Avg Rating / 5)
              × 100.
            </p>
          </div>
          {compact && (
            <Link
              href="/reports"
              className="inline-flex items-center gap-1 text-xs font-semibold text-admin-accent hover:underline"
            >
              Full Report
              <ArrowRight size={14} />
            </Link>
          )}
        </CardHeader>

        <DataTable
          data={visibleRows}
          columns={leaderboardColumns}
          keyExtractor={(row) => row.technician_id}
          className="border-0 rounded-none shadow-none"
          emptyState={
            <EmptyState
              asCard={false}
              icon={<Star size={32} className="text-admin-text-muted" />}
              heading="No technician feedback yet"
              subtext="Completed job customer ratings will populate technician scores automatically."
            />
          }
          renderMobileCard={(row) => {
            const qualified = row.feedback_count >= minReviews;
            return (
              <div className="space-y-2 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="font-semibold text-sm text-admin-text-primary truncate">{row.name}</span>
                    {topTech?.technician_id === row.technician_id && <Badge variant="success">Top</Badge>}
                    {!qualified && row.feedback_count > 0 && <Badge variant="neutral">Under {minReviews}</Badge>}
                  </div>
                  <span className="font-bold text-sm font-mono text-admin-text-primary shrink-0">
                    {row.feedback_count > 0 ? `${row.performance_score.toFixed(1)}%` : '—'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-admin-text-secondary">
                  <span>
                    {row.feedback_count > 0 ? `${row.avg_technician_rating.toFixed(2)} ★` : 'No rating'} · {row.feedback_count} reviews · {row.completed_jobs} jobs
                  </span>
                  <Link
                    href={`/reports/technicians/${row.technician_id}`}
                    className="inline-flex items-center gap-1 font-semibold text-admin-accent hover:underline"
                  >
                    View Details
                    <ArrowRight size={12} />
                  </Link>
                </div>
              </div>
            );
          }}
        />
      </Card>
    </div>
  );
}
