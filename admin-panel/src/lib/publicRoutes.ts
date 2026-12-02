/**
 * Shared public-route helpers for client auth guards.
 * Ensures unauthenticated visitors on public entry points (/login, /reset-password,
 * /feedback/*, /api/*) or active Supabase recovery callbacks are not bounced to /login.
 */

export function hasRecoveryTokenInUrl(search = '', hash = ''): boolean {
  if (!search && !hash) return false;
  const cleanSearch = search.startsWith('?') ? search.slice(1) : search;
  const cleanHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const searchParams = new URLSearchParams(cleanSearch);
  const hashParams = new URLSearchParams(cleanHash);

  return Boolean(
    searchParams.get('code') ||
      searchParams.get('type') === 'recovery' ||
      searchParams.get('error') ||
      searchParams.get('error_description') ||
      hashParams.get('access_token') ||
      hashParams.get('type') === 'recovery' ||
      hashParams.get('error') ||
      hashParams.get('error_description')
  );
}

export function isPublicRoute(
  pathname: string | null | undefined,
  search = '',
  hash = ''
): boolean {
  if (!pathname) return false;
  const normalized = pathname.replace(/\/+$/, '') || '/';

  if (normalized === '/login') return true;
  if (normalized === '/reset-password') return true;
  if (normalized === '/feedback' || normalized.startsWith('/feedback/')) return true;
  if (normalized === '/api' || normalized.startsWith('/api/')) return true;
  if (hasRecoveryTokenInUrl(search, hash)) return true;

  return false;
}

export function shouldRedirectUnauthenticated(
  pathname: string | null | undefined,
  search = '',
  hash = ''
): boolean {
  return !isPublicRoute(pathname, search, hash);
}
