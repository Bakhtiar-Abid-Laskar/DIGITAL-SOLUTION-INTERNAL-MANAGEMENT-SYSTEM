export interface CustomerSummary {
  id?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
}

export interface JobCustomerSource {
  customer_name?: string | null;
  customer_contact?: string | null;
  customer_email?: string | null;
  customer_address?: string | null;
  customer?: CustomerSummary | null;
}

export interface ResolvedCustomerDetails {
  name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
}

function cleanCustomerText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'null' || lower === 'undefined') return null;
  return trimmed;
}

/**
 * Resolves customer contact and address details from a job row and its optional
 * joined `customers` relation, preferring explicit job-level values when present.
 */
export function resolveJobCustomerDetails(
  job: JobCustomerSource | null | undefined
): ResolvedCustomerDetails {
  if (!job) {
    return { name: null, phone: null, email: null, address: null };
  }

  return {
    name: cleanCustomerText(job.customer_name) ?? cleanCustomerText(job.customer?.name),
    phone: cleanCustomerText(job.customer_contact) ?? cleanCustomerText(job.customer?.phone),
    email: cleanCustomerText(job.customer_email) ?? cleanCustomerText(job.customer?.email),
    address: cleanCustomerText(job.customer_address) ?? cleanCustomerText(job.customer?.address),
  };
}

/**
 * Formats an optional field cleanly without ever showing blank or literal "null".
 */
export function formatFieldOrFallback(
  value: string | null | undefined,
  fallback = 'Not provided'
): string {
  return cleanCustomerText(value) ?? fallback;
}

/**
 * Builds a sanitized `tel:` URI for tap-to-call actions.
 */
export function buildTelUrl(phone: string | null | undefined): string | null {
  const cleaned = cleanCustomerText(phone);
  if (!cleaned) return null;

  const hasPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 5) return null;

  return `tel:${hasPlus ? '+' : ''}${digits}`;
}

/**
 * Builds a URL-encoded Google Maps search URL for web or native fallback.
 */
export function buildGoogleMapsWebUrl(address: string | null | undefined): string | null {
  const cleaned = cleanCustomerText(address);
  if (!cleaned) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleaned)}`;
}

/**
 * Builds a platform-appropriate maps URL (`geo:` on Android, `maps:` on iOS, Google Maps HTTPS on web).
 */
export function buildMapsUrl(
  address: string | null | undefined,
  platform: 'android' | 'ios' | 'web' = 'web'
): string | null {
  const cleaned = cleanCustomerText(address);
  if (!cleaned) return null;

  const encoded = encodeURIComponent(cleaned);
  if (platform === 'android') {
    return `geo:0,0?q=${encoded}`;
  }
  if (platform === 'ios') {
    return `maps:0,0?q=${encoded}`;
  }
  return buildGoogleMapsWebUrl(cleaned);
}
