export const MIN_RANKING_REVIEWS = 5;

export interface TechnicianPerformanceSummary {
  total_reviews: number;
  avg_technician_rating: number;
  low_ratings_count: number;
  requests_sent: number;
  requests_submitted: number;
  completion_rate: number;
  min_reviews_threshold: number;
}

export interface TechnicianPerformanceRow {
  technician_id: string;
  name: string;
  is_active?: boolean;
  review_count: number;
  avg_technician_rating: number;
  avg_experience_rating: number;
  performance_score: number;
  low_rating_count: number;
  star_1: number;
  star_2: number;
  star_3: number;
  star_4: number;
  star_5: number;
  completed_jobs: number;
  feedback_count: number;
  qualified: boolean;
}

export interface TechnicianScoreHistoryPoint {
  month: string;
  review_count: number;
  avg_rating: number;
  score: number;
}

export interface TechnicianReviewDetail {
  id: string;
  feedback_request_id: string;
  job_id: string;
  technician_id: string;
  technician_rating: number;
  review_source: string;
  created_at: string;
  admin_response: string | null;
  admin_responded_at: string | null;
  resolved: boolean;
  resolved_at: string | null;
  job?: { job_code?: string | null; device_type_id?: string | null; status?: string | null } | null;
  feedback_request?: {
    experience_rating?: number | null;
    review_message?: string | null;
    submitted_at?: string | null;
  } | null;
}

/**
 * Computes Technician Score percentage from average technician rating:
 * (average technician rating / 5) * 100, rounded to 1 decimal place.
 */
export function computeTechnicianScore(avgTechnicianRating: number): number {
  if (!Number.isFinite(avgTechnicianRating) || avgTechnicianRating <= 0) return 0;
  const clamped = Math.min(5, Math.max(0, avgTechnicianRating));
  return Math.round((clamped / 5) * 1000) / 10;
}

/**
 * Picks the top-ranked technician, requiring at least `minReviews` (default 5)
 * before a technician can rank at the top. Returns null if no technician qualifies yet.
 */
export function selectTopTechnician(
  rows: TechnicianPerformanceRow[],
  minReviews = MIN_RANKING_REVIEWS
): TechnicianPerformanceRow | null {
  const qualified = rows
    .filter((r) => Number(r.review_count) >= minReviews)
    .sort((a, b) => {
      const scoreDiff = Number(b.performance_score) - Number(a.performance_score);
      if (scoreDiff !== 0) return scoreDiff;
      return Number(b.review_count) - Number(a.review_count);
    });
  return qualified[0] || null;
}

/**
 * Computes feedback completion rate percentage: (submitted / sent) * 100.
 */
export function computeFeedbackCompletionRate(sent: number, submitted: number): number {
  if (!Number.isFinite(sent) || sent <= 0 || !Number.isFinite(submitted) || submitted <= 0) {
    return 0;
  }
  return Math.round((submitted / sent) * 1000) / 10;
}
