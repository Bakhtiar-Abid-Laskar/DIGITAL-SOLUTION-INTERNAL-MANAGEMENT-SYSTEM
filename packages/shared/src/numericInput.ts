export interface NormalizeNumericBlurOptions {
  min?: number;
  max?: number;
  fallback?: number;
  keepEmptyOnBlur?: boolean;
}

export interface NormalizedNumericResult {
  text: string;
  value: number;
}

/**
 * Sanitizes raw user text while typing in a numeric input so empty strings,
 * decimal points, and intermediate drafts are preserved without forcing "0".
 */
export function sanitizeNumericDraft(raw: string, allowDecimal = true): string {
  const cleaned = allowDecimal
    ? raw.replace(/[^0-9.]/g, '')
    : raw.replace(/[^0-9]/g, '');

  if (!allowDecimal) {
    return cleaned;
  }

  const firstDotIndex = cleaned.indexOf('.');
  if (firstDotIndex === -1) {
    return cleaned;
  }

  return (
    cleaned.slice(0, firstDotIndex + 1) +
    cleaned.slice(firstDotIndex + 1).replace(/\./g, '')
  );
}

/**
 * Parses a draft numeric string (or number) safely without coercing empty
 * or invalid input unless a fallback is specified.
 */
export function parseNumericDraft(
  raw: string | number | null | undefined,
  fallback = 0
): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : fallback;
  }
  if (raw === null || raw === undefined) {
    return fallback;
  }
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '.') {
    return fallback;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Resolves a tax percent input while preserving explicit 0% tax rates.
 * Avoids `Number(tax) || 18` coercion bugs when tax is 0 or "0".
 */
export function resolveTaxPercent(
  raw: string | number | null | undefined,
  defaultTax = 18
): number {
  if (raw === null || raw === undefined) {
    return defaultTax;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.max(0, raw) : defaultTax;
  }
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '.') {
    return defaultTax;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : defaultTax;
}

/**
 * Normalizes a numeric draft string on input blur, clamping bounds and
 * optionally keeping empty inputs blank so placeholders remain visible.
 */
export function normalizeNumericBlur(
  raw: string,
  options: NormalizeNumericBlurOptions = {}
): NormalizedNumericResult {
  const { min, max, fallback = 0, keepEmptyOnBlur = false } = options;
  const trimmed = raw.trim();

  if (trimmed === '' || trimmed === '.') {
    if (keepEmptyOnBlur) {
      return { text: '', value: fallback };
    }
    const clampedFallback = clampValue(fallback, min, max);
    return { text: String(clampedFallback), value: clampedFallback };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    if (keepEmptyOnBlur) {
      return { text: '', value: fallback };
    }
    const clampedFallback = clampValue(fallback, min, max);
    return { text: String(clampedFallback), value: clampedFallback };
  }

  const clamped = clampValue(parsed, min, max);
  return { text: String(clamped), value: clamped };
}

function clampValue(value: number, min?: number, max?: number): number {
  let result = value;
  if (min !== undefined && result < min) {
    result = min;
  }
  if (max !== undefined && result > max) {
    result = max;
  }
  return result;
}
