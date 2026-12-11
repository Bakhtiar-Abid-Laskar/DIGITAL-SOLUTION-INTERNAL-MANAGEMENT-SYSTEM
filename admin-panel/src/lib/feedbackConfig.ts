import { FEEDBACK_LINK_VALIDITY_DAYS as SHARED_VALIDITY_DAYS, MAIN_SITE_URL } from '@repairshop/shared/shopConfig';

/**
 * Feedback link validity window preserved from the existing Phase 5 contract
 * (`feedback_requests.expires_at` default + Edge creation rule).
 */
export const FEEDBACK_LINK_VALIDITY_DAYS = SHARED_VALIDITY_DAYS;

/**
 * Switchable behavior for already-submitted tokens:
 * - false (default): render friendly "Thank you, your feedback has been received" card with CTA to main site.
 * - true: perform 307 redirect to main site, identical to expired/invalid links.
 */
export const REDIRECT_IF_ALREADY_SUBMITTED = false;

/**
 * Notice countdown when an open form expires before the customer submits.
 */
export const EXPIRED_REDIRECT_DELAY_SECONDS = 3;

/**
 * Strictly resolved main website destination for expired/invalid feedback links.
 * Never accepts query parameters or user-supplied URLs (prevents open redirects).
 */
export function resolveMainSiteUrl(): string {
  const candidate = (process.env.NEXT_PUBLIC_MAIN_SITE_URL || '').trim();
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      // Fall back to verified default below
    }
  }
  return MAIN_SITE_URL;
}
