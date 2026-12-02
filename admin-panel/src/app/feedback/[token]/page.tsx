'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, ExternalLink, Lock, Star, Wrench } from 'lucide-react';

interface PublicTechnician {
  technician_id: string;
  first_name: string;
}

interface FeedbackContextPayload {
  job_display_id: string;
  device_label: string;
  template_type: 'completed' | 'not_repairable';
  technicians: PublicTechnician[];
}

const NEUTRAL_INVALID_TEXT = 'This link is no longer valid';
const MAX_COMMENT_LENGTH = 1000;

function StarPicker({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (rating: number) => void;
  label: string;
}) {
  const labels = ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent'];

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-800">{label}</span>
        {value > 0 && (
          <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
            {value}/5 · {labels[value]}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((star) => {
          const active = star <= value;
          return (
            <button
              key={star}
              type="button"
              onClick={() => onChange(star)}
              aria-label={`${star} star${star > 1 ? 's' : ''}`}
              aria-checked={value === star}
              role="radio"
              className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                active
                  ? 'border-amber-400 bg-amber-50 text-amber-500 shadow-xs'
                  : 'border-slate-200 bg-white text-slate-300 hover:border-amber-300 hover:text-amber-400'
              }`}
            >
              <Star className="h-6 w-6" fill={active ? 'currentColor' : 'none'} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function CustomerFeedbackPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [loading, setLoading] = useState(true);
  const [invalidMessage, setInvalidMessage] = useState<string | null>(null);
  const [transientError, setTransientError] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState(0);
  const [context, setContext] = useState<FeedbackContextPayload | null>(null);

  const [techRatings, setTechRatings] = useState<Record<string, number>>({});
  const [experienceRating, setExperienceRating] = useState<number>(0);
  const [reviewMessage, setReviewMessage] = useState<string>('');
  const [honeypot, setHoneypot] = useState<string>('');

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedGoogleLink, setSubmittedGoogleLink] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadFeedbackContext() {
      if (!token) {
        if (active) {
          setInvalidMessage(NEUTRAL_INVALID_TEXT);
          setTransientError(null);
          setLoading(false);
        }
        return;
      }

      if (active) {
        setLoading(true);
        setInvalidMessage(null);
        setTransientError(null);
      }

      try {
        const res = await fetch(`/api/feedback?token=${encodeURIComponent(token)}`, {
          method: 'GET',
          cache: 'no-store',
        });

        const data = await res.json().catch(() => null);
        if (!active) return;

        if (!res.ok || !data) {
          if (res.status === 404 || res.status === 410) {
            setInvalidMessage(NEUTRAL_INVALID_TEXT);
          } else {
            setTransientError(
              data?.error
                ? String(data.error)
                : 'Unable to load the feedback form right now. Please try again.'
            );
          }
          setLoading(false);
          return;
        }

        const payload = data as FeedbackContextPayload;
        setContext(payload);
        const initialRatings: Record<string, number> = {};
        for (const tech of payload.technicians || []) {
          initialRatings[tech.technician_id] = 0;
        }
        setTechRatings(initialRatings);
        setLoading(false);
      } catch {
        if (active) {
          setTransientError('Network error while loading the feedback form. Please try again.');
          setLoading(false);
        }
      }
    }

    loadFeedbackContext();
    return () => {
      active = false;
    };
  }, [token, retrySeed]);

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

      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.submitted) {
        if (res.status === 404 || res.status === 410) {
          setInvalidMessage(NEUTRAL_INVALID_TEXT);
        } else {
          setFormError(data?.error || 'Unable to submit feedback right now. Please try again.');
        }
        setSubmitting(false);
        return;
      }

      setSubmittedGoogleLink(
        typeof data.google_review_link === 'string' ? data.google_review_link : ''
      );
      setSubmitting(false);
    } catch {
      setFormError('Network error while submitting feedback. Please try again.');
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 animate-pulse">
        <div className="h-5 w-44 rounded bg-slate-200" />
        <div className="h-4 w-64 rounded bg-slate-100" />
        <div className="h-16 w-full rounded-xl bg-slate-100" />
        <div className="h-16 w-full rounded-xl bg-slate-100" />
      </div>
    );
  }

  if (transientError) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-xs space-y-4">
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-slate-900">Unable to load feedback form</h1>
          <p className="text-sm text-slate-600">{transientError}</p>
        </div>
        <button
          type="button"
          onClick={() => setRetrySeed((n) => n + 1)}
          className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (invalidMessage) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs space-y-3">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">{invalidMessage}</h1>
        <p className="text-sm text-slate-600">
          Please contact Digital Solution if you need assistance with your repair job.
        </p>
      </div>
    );
  }

  if (submittedGoogleLink !== null) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-white p-6 sm:p-8 text-center shadow-xs space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-slate-900">Thank you for your feedback!</h1>
          <p className="text-sm text-slate-600">
            Your rating for job <span className="font-semibold">#{context?.job_display_id}</span>{' '}
            has been recorded and helps Digital Solution improve our service.
          </p>
        </div>

        {submittedGoogleLink ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <p className="text-sm font-medium text-slate-800">
              Would you also like to share a quick review on Google?
            </p>
            <a
              href={submittedGoogleLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              Leave a Google Review
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        ) : null}
      </div>
    );
  }

  if (!context) return null;

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-xs space-y-6"
    >
      <div className="border-b border-slate-100 pb-4 space-y-1.5">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
          <Wrench className="h-3.5 w-3.5" />
          Job #{context.job_display_id}
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          {context.template_type === 'not_repairable'
            ? 'How was your service experience?'
            : 'Rate your repair & technician'}
        </h1>
        <p className="text-sm text-slate-600">
          Device: <span className="font-medium text-slate-800">{context.device_label}</span>
        </p>
      </div>

      {/* Honeypot input kept invisible for legitimate users */}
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

      <div className="space-y-5">
        <div className="space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Technician Rating{context.technicians.length > 1 ? 's' : ''}
          </p>
          {context.technicians.map((tech) => (
            <div
              key={tech.technician_id}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <StarPicker
                label={`Technician: ${tech.first_name}`}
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

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <StarPicker
            label="Overall Repair Experience"
            value={experienceRating}
            onChange={setExperienceRating}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="review-message" className="text-sm font-semibold text-slate-800">
              Written Feedback <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <span className="text-xs text-slate-400">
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
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
      </div>

      {formError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {formError}
        </div>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-xl bg-blue-600 px-5 py-3.5 text-sm font-bold text-white shadow-xs hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 transition-colors"
      >
        {submitting ? 'Submitting Feedback...' : 'Submit Feedback'}
      </button>
    </form>
  );
}
