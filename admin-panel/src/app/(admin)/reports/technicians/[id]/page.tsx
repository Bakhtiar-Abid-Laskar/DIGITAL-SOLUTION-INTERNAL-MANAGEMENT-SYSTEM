'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  MessageSquare,
  Star,
} from 'lucide-react';
import {
  MIN_RANKING_REVIEWS,
  TechnicianPerformanceRow,
  TechnicianScoreHistoryPoint,
} from '@repairshop/shared';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/common/ToastProvider';
import { PageHeader } from '@/components/common/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/Card';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DataTableSkeleton } from '@/components/common/Skeleton';

interface TechDetailStatsPayload {
  technician?: TechnicianPerformanceRow | null;
  score_history?: TechnicianScoreHistoryPoint[];
}

interface AdminReviewRow {
  id: string;
  feedback_request_id: string;
  job_id: string;
  job_code: string;
  device_label: string;
  technician_id: string;
  technician_rating: number;
  experience_rating: number | null;
  review_message: string | null;
  template_type: 'completed' | 'not_repairable';
  created_at: string;
  admin_response: string | null;
  admin_responded_at: string | null;
  resolved: boolean;
  resolved_at: string | null;
}

export default function TechnicianPerformanceDetailPage() {
  const params = useParams<{ id: string }>();
  const technicianId = typeof params?.id === 'string' ? params.id : '';

  const { sessionUser, role, isLoading: authLoading } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<TechnicianPerformanceRow | null>(null);
  const [scoreHistory, setScoreHistory] = useState<TechnicianScoreHistoryPoint[]>([]);
  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [onlyLowRatings, setOnlyLowRatings] = useState(false);

  const [draftResponses, setDraftResponses] = useState<Record<string, string>>({});
  const [savingReviewId, setSavingReviewId] = useState<string | null>(null);

  const fetchDetailData = useCallback(async () => {
    if (!technicianId) return null;
    const [statsRes, reviewsRes] = await Promise.all([
      supabase.rpc('get_technician_performance_stats', {
        p_technician_id: technicianId,
        p_min_reviews: MIN_RANKING_REVIEWS,
      }),
      supabase
        .from('technician_reviews')
        .select(
          `
          id,
          feedback_request_id,
          job_id,
          technician_id,
          technician_rating,
          created_at,
          admin_response,
          admin_responded_at,
          resolved,
          resolved_at,
          feedback_requests (
            experience_rating,
            review_message,
            template_type
          ),
          jobs (
            job_code,
            device_type_id
          )
        `
        )
        .eq('technician_id', technicianId)
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (statsRes.error) throw new Error(statsRes.error.message);
    if (reviewsRes.error) throw new Error(reviewsRes.error.message);

    const parsedStats = (statsRes.data || {}) as TechDetailStatsPayload;
    const mapped: AdminReviewRow[] = ((reviewsRes.data || []) as Array<Record<string, unknown>>).map(
      (row) => {
        const reqObj = Array.isArray(row.feedback_requests)
          ? (row.feedback_requests[0] as Record<string, unknown> | undefined)
          : (row.feedback_requests as Record<string, unknown> | null);
        const jobObj = Array.isArray(row.jobs)
          ? (row.jobs[0] as Record<string, unknown> | undefined)
          : (row.jobs as Record<string, unknown> | null);

        return {
          id: String(row.id),
          feedback_request_id: String(row.feedback_request_id),
          job_id: String(row.job_id),
          job_code: String(jobObj?.job_code || 'Job'),
          device_label:
            (typeof jobObj?.device_type_id === 'string' && jobObj.device_type_id.trim()) ||
            'Device Repair',
          technician_id: String(row.technician_id),
          technician_rating: Number(row.technician_rating) || 0,
          experience_rating:
            typeof reqObj?.experience_rating === 'number' ? reqObj.experience_rating : null,
          review_message:
            typeof reqObj?.review_message === 'string' ? reqObj.review_message : null,
          template_type:
            reqObj?.template_type === 'not_repairable' ? 'not_repairable' : 'completed',
          created_at: String(row.created_at),
          admin_response: typeof row.admin_response === 'string' ? row.admin_response : null,
          admin_responded_at:
            typeof row.admin_responded_at === 'string' ? row.admin_responded_at : null,
          resolved: Boolean(row.resolved),
          resolved_at: typeof row.resolved_at === 'string' ? row.resolved_at : null,
        };
      }
    );

    const initialDrafts: Record<string, string> = {};
    for (const item of mapped) {
      initialDrafts[item.id] = item.admin_response || '';
    }

    return {
      technician: parsedStats.technician || null,
      scoreHistory: Array.isArray(parsedStats.score_history) ? parsedStats.score_history : [],
      mapped,
      initialDrafts,
    };
  }, [technicianId]);

  const loadDetail = useCallback(async () => {
    if (!technicianId) return;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchDetailData();
      if (result) {
        setStats(result.technician);
        setScoreHistory(result.scoreHistory);
        setReviews(result.mapped);
        setDraftResponses(result.initialDrafts);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load technician details.');
    } finally {
      setLoading(false);
    }
  }, [technicianId, fetchDetailData]);

  useEffect(() => {
    if (role !== 'admin') return;
    let active = true;
    fetchDetailData()
      .then((result) => {
        if (!active || !result) return;
        setStats(result.technician);
        setScoreHistory(result.scoreHistory);
        setReviews(result.mapped);
        setDraftResponses(result.initialDrafts);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load technician details.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [role, fetchDetailData]);

  const filteredReviews = useMemo(
    () => (onlyLowRatings ? reviews.filter((r) => r.technician_rating <= 2) : reviews),
    [reviews, onlyLowRatings]
  );

  async function handleSaveAdminAction(reviewId: string, markResolved: boolean) {
    if (!sessionUser?.id) return;
    setSavingReviewId(reviewId);
    try {
      const responseText = (draftResponses[reviewId] || '').trim();
      const now = new Date().toISOString();

      const { error: updateErr } = await supabase
        .from('technician_reviews')
        .update({
          admin_response: responseText || null,
          admin_responded_at: responseText ? now : null,
          resolved: markResolved,
          resolved_by: markResolved ? sessionUser.id : null,
          resolved_at: markResolved ? now : null,
        })
        .eq('id', reviewId);

      if (updateErr) throw new Error(updateErr.message);

      showToast(
        markResolved ? 'Review marked as resolved.' : 'Admin response saved.',
        'success'
      );
      await loadDetail();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not update review.', 'error');
    } finally {
      setSavingReviewId(null);
    }
  }

  if (authLoading || (role === 'admin' && loading)) {
    return <DataTableSkeleton rows={6} cols={4} />;
  }

  if (role !== 'admin') {
    return (
      <div className="h-full flex items-center justify-center">
        <EmptyState
          icon={<Lock className="w-12 h-12 text-admin-urgent-fg" />}
          heading="Access Denied"
          subtext="Technician review details are restricted to administrators only."
        />
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={loadDetail} />;
  }

  if (!stats) {
    return (
      <EmptyState
        heading="Technician Not Found"
        subtext="No performance records matched this technician."
        action={
          <Link href="/reports" className="text-sm font-semibold text-admin-accent hover:underline">
            Back to Reports
          </Link>
        }
      />
    );
  }

  const distribution = [
    { stars: 5, count: stats.star_5 },
    { stars: 4, count: stats.star_4 },
    { stars: 3, count: stats.star_3 },
    { stars: 2, count: stats.star_2 },
    { stars: 1, count: stats.star_1 },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto w-full">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-admin-text-secondary hover:text-admin-text-primary"
        >
          <ArrowLeft size={16} />
          Back to Reports
        </Link>
        <Badge variant={stats.feedback_count >= MIN_RANKING_REVIEWS ? 'success' : 'neutral'}>
          {stats.feedback_count >= MIN_RANKING_REVIEWS
            ? 'Qualified for Leaderboard'
            : `Needs ${MIN_RANKING_REVIEWS}+ reviews to qualify (${stats.feedback_count}/${MIN_RANKING_REVIEWS})`}
        </Badge>
      </div>

      <PageHeader
        title={stats.name}
        description="Customer feedback breakdown, rating history, and resolution log."
      />

      {/* Metric Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <Card noAccentLine className="p-4">
          <p className="text-xs font-semibold uppercase text-admin-text-muted">Tech Avg Rating</p>
          <p className="mt-1.5 text-2xl font-bold text-admin-text-primary">
            {stats.feedback_count > 0 ? `${stats.avg_technician_rating.toFixed(2)} ★` : '—'}
          </p>
        </Card>
        <Card noAccentLine className="p-4">
          <p className="text-xs font-semibold uppercase text-admin-text-muted">Experience Avg</p>
          <p className="mt-1.5 text-2xl font-bold text-admin-text-primary">
            {stats.feedback_count > 0 ? `${stats.avg_experience_rating.toFixed(2)} ★` : '—'}
          </p>
        </Card>
        <Card noAccentLine className="p-4">
          <p className="text-xs font-semibold uppercase text-admin-text-muted">Completed Jobs</p>
          <p className="mt-1.5 text-2xl font-bold text-admin-text-primary font-mono">
            {stats.completed_jobs}
          </p>
        </Card>
        <Card noAccentLine className="p-4">
          <p className="text-xs font-semibold uppercase text-admin-text-muted">Feedback Count</p>
          <p className="mt-1.5 text-2xl font-bold text-admin-text-primary font-mono">
            {stats.feedback_count}
          </p>
        </Card>
        <Card noAccentLine className="p-4">
          <p className="text-xs font-semibold uppercase text-admin-text-muted">Performance Score</p>
          <p className="mt-1.5 text-2xl font-bold text-admin-accent font-mono">
            {stats.feedback_count > 0 ? `${stats.performance_score.toFixed(1)}%` : '—'}
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Rating Distribution */}
        <Card noAccentLine>
          <CardHeader>
            <CardTitle className="text-base font-semibold">1 to 5 Star Distribution</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {distribution.map((row) => {
              const pct =
                stats.feedback_count > 0
                  ? Math.round((row.count / stats.feedback_count) * 100)
                  : 0;
              return (
                <div key={row.stars} className="flex items-center gap-3 text-sm">
                  <span className="w-10 font-semibold text-admin-text-primary">{row.stars} ★</span>
                  <div className="flex-1 h-2.5 rounded-full bg-admin-bg-subtle overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        row.stars <= 2 ? 'bg-red-500' : 'bg-amber-400'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-14 text-right font-mono text-xs text-admin-text-secondary">
                    {row.count} ({pct}%)
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Score History */}
        <Card noAccentLine>
          <CardHeader>
            <CardTitle className="text-base font-semibold">Recent Score History</CardTitle>
          </CardHeader>
          <CardContent>
            {scoreHistory.length === 0 ? (
              <p className="text-sm text-admin-text-muted">
                Monthly score history will appear once reviews are recorded.
              </p>
            ) : (
              <div className="space-y-2.5">
                {scoreHistory.map((point) => (
                  <div
                    key={point.month}
                    className="flex items-center justify-between rounded-lg border border-admin-border px-3 py-2 text-sm"
                  >
                    <span className="font-mono font-semibold text-admin-text-primary">
                      {point.month}
                    </span>
                    <div className="flex items-center gap-4">
                      <span className="text-xs text-admin-text-secondary">
                        {point.review_count} review{point.review_count === 1 ? '' : 's'}
                      </span>
                      <span className="font-semibold text-admin-text-primary">
                        {point.avg_rating.toFixed(2)} ★
                      </span>
                      <Badge variant={point.score >= 80 ? 'success' : point.score >= 60 ? 'warning' : 'danger'}>
                        {point.score.toFixed(1)}%
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Reviews & Low Rating Resolution */}
      <Card noAccentLine>
        <CardHeader className="flex flex-row items-center justify-between gap-3 flex-wrap border-b border-admin-border pb-4">
          <div className="flex items-center gap-2">
            <MessageSquare size={18} className="text-admin-accent" />
            <CardTitle className="text-base font-semibold">
              Customer Reviews & Low-Rating Resolution
            </CardTitle>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={onlyLowRatings ? 'outline' : 'primary'}
              onClick={() => setOnlyLowRatings(false)}
            >
              All ({reviews.length})
            </Button>
            <Button
              size="sm"
              variant={onlyLowRatings ? 'primary' : 'outline'}
              onClick={() => setOnlyLowRatings(true)}
            >
              Low Ratings ({reviews.filter((r) => r.technician_rating <= 2).length})
            </Button>
          </div>
        </CardHeader>
        <CardContent className="divide-y divide-admin-border">
          {filteredReviews.length === 0 ? (
            <div className="py-8">
              <EmptyState
                asCard={false}
                icon={<Star size={32} className="text-admin-text-muted" />}
                heading={onlyLowRatings ? 'No low ratings' : 'No reviews recorded yet'}
                subtext={
                  onlyLowRatings
                    ? 'This technician has no 1 or 2 star customer ratings.'
                    : 'Submitted customer reviews will appear here.'
                }
              />
            </div>
          ) : (
            filteredReviews.map((review) => {
              const isLow = review.technician_rating <= 2;
              const isSaving = savingReviewId === review.id;
              return (
                <div key={review.id} className="py-5 space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          href={`/jobs/${review.job_id}`}
                          className="font-mono text-sm font-bold text-admin-accent hover:underline"
                        >
                          #{review.job_code}
                        </Link>
                        <span className="text-xs text-admin-text-secondary">
                          {review.device_label}
                        </span>
                        <Badge variant={isLow ? 'danger' : 'success'}>
                          Tech: {review.technician_rating}/5 ★
                        </Badge>
                        {review.experience_rating !== null && (
                          <Badge variant="neutral">
                            Experience: {review.experience_rating}/5 ★
                          </Badge>
                        )}
                        {review.resolved && (
                          <Badge variant="success">
                            <CheckCircle2 size={12} className="mr-1 inline" />
                            Resolved
                          </Badge>
                        )}
                        {isLow && !review.resolved && (
                          <Badge variant="warning">
                            <AlertTriangle size={12} className="mr-1 inline" />
                            Needs Follow-up
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-admin-text-muted">
                        Submitted {new Date(review.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* Customer comment strictly rendered as plain JSX text (never HTML) */}
                  <div className="rounded-lg border border-admin-border bg-admin-bg-subtle p-3 text-sm text-admin-text-primary whitespace-pre-wrap">
                    {review.review_message ? review.review_message : 'No written comment provided.'}
                  </div>

                  {/* Admin internal response + resolve controls (never edits customer rating/text) */}
                  <div className="space-y-2 pt-1">
                    <label
                      htmlFor={`admin-resp-${review.id}`}
                      className="block text-xs font-semibold uppercase text-admin-text-muted"
                    >
                      Admin Response / Resolution Note
                    </label>
                    <textarea
                      id={`admin-resp-${review.id}`}
                      rows={2}
                      value={draftResponses[review.id] ?? ''}
                      onChange={(e) =>
                        setDraftResponses((prev) => ({
                          ...prev,
                          [review.id]: e.target.value,
                        }))
                      }
                      placeholder="Add internal resolution note or follow-up outcome..."
                      className="w-full rounded-lg border border-admin-border bg-admin-bg-surface px-3 py-2 text-sm text-admin-text-primary focus:border-admin-accent focus:outline-none"
                    />
                    <div className="flex items-center gap-2 flex-wrap">
                      <Button
                        size="sm"
                        variant="outline"
                        isLoading={isSaving}
                        onClick={() => handleSaveAdminAction(review.id, review.resolved)}
                      >
                        Save Response
                      </Button>
                      {!review.resolved && (
                        <Button
                          size="sm"
                          variant="primary"
                          isLoading={isSaving}
                          onClick={() => handleSaveAdminAction(review.id, true)}
                        >
                          Mark Resolved
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
