import { supabase } from './supabase';

const REFRESH_LEEWAY_MS = 60_000;

/**
 * Returns a valid Supabase access token, proactively refreshing when the cached
 * session token is missing or within 60s of expiry.
 */
export async function getFreshAccessToken(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh) {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const expiresAtMs = typeof session?.expires_at === 'number' ? session.expires_at * 1000 : null;
    const isNearExpiry = expiresAtMs !== null && expiresAtMs <= Date.now() + REFRESH_LEEWAY_MS;

    if (session?.access_token && !isNearExpiry) {
      return session.access_token;
    }
  }

  const {
    data: { session: refreshed },
    error,
  } = await supabase.auth.refreshSession();

  if (error || !refreshed?.access_token) {
    return null;
  }

  return refreshed.access_token;
}

async function clearStaleLocalSession(): Promise<void> {
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Best-effort cleanup of dead local session
  }
}

/**
 * Executes an authenticated `fetch` with a fresh Bearer token, retrying once
 * after forcing a Supabase session refresh if the server responds with 401.
 * Clears dead local sessions (`session_not_found`) so `AuthContext` redirects cleanly to `/login`.
 * Returns `null` if no valid session token is available.
 */
export async function fetchWithFreshAuth(
  input: string,
  init: RequestInit = {},
): Promise<Response | null> {
  const token = await getFreshAccessToken(false);
  if (!token) {
    await clearStaleLocalSession();
    return null;
  }

  const makeRequest = (bearerToken: string) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${bearerToken}`);
    return fetch(input, { ...init, headers });
  };

  const firstRes = await makeRequest(token);
  if (firstRes.status !== 401) {
    return firstRes;
  }

  const refreshedToken = await getFreshAccessToken(true);
  if (!refreshedToken) {
    await clearStaleLocalSession();
    return firstRes;
  }

  const retryRes = await makeRequest(refreshedToken);
  if (retryRes.status === 401) {
    await clearStaleLocalSession();
  }
  return retryRes;
}
