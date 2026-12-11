'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  RefreshCw,
  Star,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { FeedbackContextPayload } from '@/lib/feedbackServer';
import { EXPIRED_REDIRECT_DELAY_SECONDS } from '@/lib/feedbackConfig';
import { formatDate } from '@/utils/formatDate';

interface FeedbackFormClientProps {
  token: string;
  initialState: 'valid' | 'submitted' | 'rate_limited' | 'error';
  initialContext?: FeedbackContextPayload | null;
  initialJobDisplayId?: string | null;
  initialError?: string | null;
  mainSiteUrl: string;
}

const MAX_COMMENT_LENGTH = 1000;
const RATING_LABELS = ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent'] as const;

function StarPicker({
  value,
  onChange,
  label,
  hint,
}: {
  value: number;
  onChange: (rating: number) => void;
  label: string;
  hint?: string;
}) {
  const [hovered, setHovered] = useState<number>(0);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeDisplay = hovered > 0 ? hovered : value;

  function handleKeyDown(e: React.KeyboardEvent, star: number) {
    let nextStar: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      nextStar = Math.min(5, star + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      nextStar = Math.max(1, star - 1);
    } else if (e.key === 'Home') {
      nextStar = 1;
    } else if (e.key === 'End') {
      nextStar = 5;
    }
    if (nextStar !== null) {
      e.preventDefault();
      onChange(nextStar);
      buttonRefs.current[nextStar - 1]?.focus();
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-sm font-semibold text-admin-text-primary">{label}</span>
          {hint ? <p className="text-xs text-admin-text-muted mt-0.5">{hint}</p> : null}
        </div>
        {value > 0 ? (
          <span className="text-xs font-semibold text-admin-pending-fg bg-admin-pending-bg border border-admin-warning-border rounded-full px-2.5 py-0.5 tabular-nums">
            {value}/5 · {RATING_LABELS[value]}
          </span>
        ) : (
          <span className="text-xs font-medium text-admin-text-muted">Tap a star</span>
        )}
      </div>

      <div
        className="flex items-center gap-2 sm:gap-2.5"
        role="radiogroup"
        aria-label={label}
        onMouseLeave={() => setHovered(0)}
      >
        {[1, 2, 3, 4, 5].map((star, idx) => {
          const filled = star <= activeDisplay;
          const isChecked = value === star;
          const isTabTarget = value > 0 ? isChecked : star === 1;

          return (
            <button
              key={star}
              ref={(el) => {
                buttonRefs.current[idx] = el;
              }}
              type="button"
              role="radio"
              tabIndex={isTabTarget ? 0 : -1}
              aria-checked={isChecked}
              aria-label={`${star} star${star > 1 ? 's' : ''} (${RATING_LABELS[star]})`}
              onClick={() => onChange(star)}
              onMouseEnter={() => setHovered(star)}
              onKeyDown={(e) => handleKeyDown(e, star)}
              className={`flex min-h-[44px] min-w-[44px] h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-lg border transition-all duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent cursor-pointer ${
                filled
                  ? 'border-admin-warning-border bg-admin-pending-bg text-admin-pending-fg shadow-2xs scale-[1.02] motion-reduce:scale-100'
                  : 'border-admin-border-control bg-admin-bg-surface text-admin-text-muted hover:border-admin-warning-border hover:text-admin-pending-fg'
              }`}
            >
              <Star className="h-5 w-5 sm:h-6 sm:w-6" fill={filled ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FeedbackFormClient({
  token,
  initialState,
  initialContext = null,
  initialJobDisplayId = null,
  initialError = null,
  mainSiteUrl,
}: FeedbackFormClientProps) {
  const [viewState, setViewState] = useState<'valid' | 'submitted' | 'expired_redirecting' | 'transient_error'>(
    initialState === 'submitted'
      ? 'submitted'
      : initialState === 'valid'
        ? 'valid'
        : 'transient_error',
  );
  const [context, setContext] = useState<FeedbackContextPayload | null>(initialContext);
  const [jobDisplayId, setJobDisplayId] = useState<string>(
    initialContext?.job_display_id || initialJobDisplayId || 'Service Job',
  );
  const [transientError, setTransientError] = useState<string | null>(initialError);
  const [retrying, setRetrying] = useState(false);

  const [techRatings, setTechRatings] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const tech of initialContext?.technicians || []) {
      map[tech.technician_id] = 0;
    }
    return map;
  });
  const [experienceRating, setExperienceRating] = useState<number>(0);
  const [reviewMessage, setReviewMessage] = useState<string>('');
  const [honeypot, setHoneypot] = useState<string>('');

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedGoogleLink, setSubmittedGoogleLink] = useState<string | null>(
    initialState === 'submitted' ? '' : null,
  );
  const [redirectCountdown, setRedirectCountdown] = useState<number>(EXPIRED_REDIRECT_DELAY_SECONDS);

  useEffect(() => {
    if (viewState !== 'expired_redirecting') return;

    const timer = window.setInterval(() => {
      setRedirectCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          window.location.replace(mainSiteUrl);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const fallback = window.setTimeout(() => {
      window.location.replace(mainSiteUrl);
    }, (EXPIRED_REDIRECT_DELAY_SECONDS + 1) * 1000);

    return () => {
      window.clearInterval(timer);
      window.clearTimeout(fallback);
    };
  }, [viewState, mainSiteUrl]);

  async function handleRetryLoad() {
    setRetrying(true);
    setTransientError(null);
    try {
      const res = await fetch(`/api/feedback?token=${encodeURIComponent(token)}`, {
        method: 'GET',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;

      if (res.status === 410 || res.status === 404) {
        setRedirectCountdown(EXPIRED_REDIRECT_DELAY_SECONDS);
        setViewState('expired_redirecting');
        return;
      }

      if (!res.ok || !data) {
        setTransientError(
          typeof data?.error === 'string'
            ? data.error
            : 'Unable to load the feedback form right now. Please try again.',
        );
        return;
      }

      if (data.state === 'submitted') {
        setJobDisplayId(String(data.job_display_id || 'Service Job'));
        setSubmittedGoogleLink('');
        setViewState('submitted');
        return;
      }

      const payload = data as unknown as FeedbackContextPayload;
      setContext(payload);
      setJobDisplayId(payload.job_display_id);
      const map: Record<string, number> = {};
      for (const tech of payload.technicians || []) {
        map[tech.technician_id] = 0;
      }
      setTechRatings(map);
      setViewState('valid');
    } catch {
      setTransientError('Network error while loading the feedback form. Please try again.');
    } finally {
      setRetrying(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!context || submitting) return;

    setFormError(null);

    const missingTech = context.technicians.find((t) => !(techRatings[t.technician_id] >= 1));
    if (missingTech) {
      setFormError(`Please rate ${missingTech.first_name} before submitting.`);
      return;
    }

    if (experienceRating < 1 || experienceRating > 5) {
      setFormError('Please rate your overall repair experience.');
      return;
    }

    if (reviewMessage.trim().length > MAX_COMMENT_LENGTH) {
      setFormError(`Written review must be ${MAX_COMMENT_LENGTH} characters or fewer.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-feedback-csrf': '1',
        },
        body: JSON.stringify({
          token,
          experience_rating: experienceRating,
          technician_ratings: context.technicians.map((t) => ({
            technician_id: t.technician_id,
            rating: techRatings[t.technician_id],
          })),
          review_message: reviewMessage.trim() || null,
          website: honeypot,
        }),
      });

      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;

      if (res.status === 410 || res.status === 404) {
        setRedirectCountdown(EXPIRED_REDIRECT_DELAY_SECONDS);
        setViewState('expired_redirecting');
        setSubmitting(false);
        return;
      }

      if (res.status === 409 || data?.already_submitted) {
        setSubmittedGoogleLink('');
        setViewState('submitted');
        setSubmitting(false);
        return;
      }

      if (!res.ok || !data?.submitted) {
        setFormError(
          typeof data?.error === 'string'
            ? data.error
            : 'Unable to submit feedback right now. Please try again.',
        );
        setSubmitting(false);
        return;
      }

      setSubmittedGoogleLink(
        typeof data.google_review_link === 'string' ? data.google_review_link : '',
      );
      setViewState('submitted');
      setSubmitting(false);
    } catch {
      setFormError('Network error while submitting feedback. Please try again.');
      setSubmitting(false);
    }
  }

  if (viewState === 'expired_redirecting') {
    return (
      <div className="rounded-2xl border border-admin-warning-border bg-admin-bg-surface shadow-card overflow-hidden animate-fade-in">
        <div className="h-1.5 w-full bg-admin-warning" />
        <div className="p-6 sm:p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-admin-pending-bg border border-admin-warning-border text-admin-pending-fg">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg sm:text-xl font-bold text-admin-text-primary">
              This feedback link has expired
            </h1>
            <p className="text-sm text-admin-text-secondary">
              Taking you to Digital Solution in{' '}
              <span className="font-semibold tabular-nums">{redirectCountdown}s</span>...
            </p>
          </div>
          <a
            href={mainSiteUrl}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-admin-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-admin-accent-dark transition-colors motion-reduce:transition-none"
          >
            Continue to Digital Solution
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  if (viewState === 'transient_error') {
    return (
      <div className="rounded-2xl border border-admin-warning-border bg-admin-bg-surface shadow-card overflow-hidden">
        <div className="h-1.5 w-full bg-admin-warning" />
        <div className="p-6 sm:p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-admin-pending-bg border border-admin-warning-border text-admin-pending-fg">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-admin-text-primary">Unable to load feedback form</h1>
            <p className="text-sm text-admin-text-secondary">
              {transientError || 'Unable to load the feedback form right now. Please try again.'}
            </p>
          </div>
          <button
            type="button"
            disabled={retrying}
            onClick={handleRetryLoad}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-admin-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-admin-accent-dark disabled:opacity-60 transition-colors motion-reduce:transition-none cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
            {retrying ? 'Retrying...' : 'Try Again'}
          </button>
        </div>
      </div>
    );
  }

  if (viewState === 'submitted') {
    const isJustSubmitted = Boolean(submittedGoogleLink);
    return (
      <div className="rounded-2xl border border-admin-success-border bg-admin-bg-surface shadow-card overflow-hidden animate-scale-in">
        <div className="h-1.5 w-full bg-admin-success" />
        <div className="p-6 sm:p-8 text-center space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-admin-completed-bg border border-admin-success-border text-admin-completed-fg">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-bold text-admin-text-primary tracking-tight">
              {isJustSubmitted ? 'Thank you!' : 'Thank you, your feedback has been received'}
            </h1>
            <p className="text-sm text-admin-text-secondary max-w-md mx-auto leading-relaxed">
              {isJustSubmitted
                ? `Your rating for job #${jobDisplayId} helps us improve our service.`
                : `Your feedback for job #${jobDisplayId} is already on file and helps Digital Solution improve our service.`}
            </p>
          </div>

          {submittedGoogleLink ? (
            <div className="rounded-xl border border-admin-border-subtle bg-admin-bg-subtle p-4 space-y-3">
              <p className="text-sm font-medium text-admin-text-primary">
                Would you also like to share a quick review on Google?
              </p>
              <a
                href={submittedGoogleLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-admin-border-control bg-admin-bg-surface px-5 py-2.5 text-sm font-semibold text-admin-text-primary hover:bg-admin-bg-hover transition-colors motion-reduce:transition-none"
              >
                Leave a Google Review
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          ) : null}

          <div className="pt-1">
            <a
              href={mainSiteUrl}
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-admin-accent px-6 py-2.5 text-sm font-semibold text-white hover:bg-admin-accent-dark transition-colors motion-reduce:transition-none"
            >
              Visit digitalsolution.cc
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (!context) return null;

  const allTechsRated = context.technicians.every((t) => (techRatings[t.technician_id] || 0) >= 1);
  const allRequiredSelected = allTechsRated && experienceRating >= 1;
  const greetingName = context.customer_first_name || 'there';
  const completionDateLabel = context.completed_at ? formatDate(context.completed_at) : null;
  const techNamesSummary = context.technicians.map((t) => t.first_name).join(', ');

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-admin-border-subtle bg-admin-bg-surface shadow-card overflow-hidden"
    >
      <div className="h-1.5 w-full bg-admin-accent" />

      <div className="p-5 sm:p-8 space-y-6">
        {/* Greeting + Safe Job Summary */}
        <div className="border-b border-admin-border-subtle pb-5 space-y-3.5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-admin-accent-dim border border-admin-border-subtle px-3 py-1 text-xs font-semibold text-admin-accent-text font-mono">
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            Job #{context.job_display_id}
          </div>

          <h1 className="text-xl sm:text-2xl font-bold text-admin-text-primary leading-snug tracking-tight">
            Hi {greetingName}, how was your experience with Digital Solution?
          </h1>

          <p className="text-sm text-admin-text-secondary">
            {context.template_type === 'not_repairable'
              ? 'Your honest feedback helps us improve our inspection & communication.'
              : 'Takes less than 30 seconds — your ratings help our technicians grow.'}
          </p>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-admin-border-subtle bg-admin-bg-subtle/70 p-3.5 text-xs">
            <div className="flex items-start gap-2 min-w-0">
              <Wrench className="h-4 w-4 text-admin-accent-text shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-admin-text-muted font-medium">Device / Service</dt>
                <dd className="font-semibold text-admin-text-primary truncate">{context.device_label}</dd>
              </div>
            </div>

            {completionDateLabel ? (
              <div className="flex items-start gap-2 min-w-0">
                <CalendarDays className="h-4 w-4 text-admin-accent-text shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="text-admin-text-muted font-medium">
                    {context.template_type === 'not_repairable' ? 'Inspected On (IST)' : 'Completed On (IST)'}
                  </dt>
                  <dd className="font-semibold text-admin-text-primary">{completionDateLabel}</dd>
                </div>
              </div>
            ) : null}

            {techNamesSummary ? (
              <div className="flex items-start gap-2 min-w-0 sm:col-span-2">
                <UserCheck className="h-4 w-4 text-admin-accent-text shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="text-admin-text-muted font-medium">
                    Assigned Technician{context.technicians.length > 1 ? 's' : ''}
                  </dt>
                  <dd className="font-semibold text-admin-text-primary truncate">{techNamesSummary}</dd>
                </div>
              </div>
            ) : null}
          </dl>
        </div>

        {/* Honeypot field */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '-9999px',
            width: '1px',
            height: '1px',
            overflow: 'hidden',
          }}
        >
          <label htmlFor="feedback-website">Leave this blank</label>
          <input
            id="feedback-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        {/* Ratings */}
        <div className="space-y-4">
          {context.technicians.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-admin-text-secondary">
                Technician Rating{context.technicians.length > 1 ? 's' : ''} *
              </p>
              {context.technicians.map((tech) => (
                <div
                  key={tech.technician_id}
                  className="rounded-xl border border-admin-border-subtle bg-admin-bg-subtle/60 p-4"
                >
                  <StarPicker
                    label={tech.first_name}
                    hint="Service quality & professionalism"
                    value={techRatings[tech.technician_id] || 0}
                    onChange={(rating) =>
                      setTechRatings((prev) => ({
                        ...prev,
                        [tech.technician_id]: rating,
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl border border-admin-border-subtle bg-admin-bg-subtle/60 p-4">
            <StarPicker
              label="Overall Service Experience *"
              hint="Timeliness, transparency & overall satisfaction"
              value={experienceRating}
              onChange={setExperienceRating}
            />
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="review-message" className="text-sm font-semibold text-admin-text-primary">
                Written Feedback <span className="font-normal text-admin-text-secondary">(optional)</span>
              </label>
              <span className="text-xs text-admin-text-muted tabular-nums">
                {reviewMessage.length}/{MAX_COMMENT_LENGTH}
              </span>
            </div>
            <textarea
              id="review-message"
              rows={4}
              maxLength={MAX_COMMENT_LENGTH}
              value={reviewMessage}
              onChange={(e) => setReviewMessage(e.target.value)}
              placeholder="Tell us what went well or how we can improve..."
              className="w-full rounded-lg border border-admin-border-control bg-admin-bg-surface px-3.5 py-2.5 text-base sm:text-sm text-admin-text-primary placeholder:text-admin-text-muted focus:border-admin-accent focus:outline-none focus:ring-2 focus:ring-admin-accent/20"
            />
          </div>
        </div>

        {formError ? (
          <div
            role="alert"
            className="rounded-lg border border-admin-danger-border bg-admin-urgent-bg px-4 py-3 text-sm font-medium text-admin-urgent-fg"
          >
            {formError}
          </div>
        ) : null}

        <div className="space-y-2">
          <button
            type="submit"
            disabled={!allRequiredSelected || submitting}
            aria-busy={submitting}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-admin-accent px-5 py-3 text-sm font-semibold text-white hover:bg-admin-accent-dark disabled:cursor-not-allowed disabled:opacity-50 transition-colors motion-reduce:transition-none cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Submitting Feedback...
              </>
            ) : (
              'Submit Feedback'
            )}
          </button>
          {!allRequiredSelected && (
            <p className="text-center text-xs text-admin-text-muted">
              Select star ratings above to enable submission.
            </p>
          )}
        </div>
      </div>
    </form>
  );
}
