const mockGetSession = jest.fn();
const mockRefreshSession = jest.fn();
const mockSignOut = jest.fn().mockResolvedValue({ error: null });

jest.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
      refreshSession: (...args: unknown[]) => mockRefreshSession(...args),
      signOut: (...args: unknown[]) => mockSignOut(...args),
    },
  },
}));

import { fetchWithFreshAuth, getFreshAccessToken } from './authFetch';

describe('authFetch', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('proactively refreshes when cached token expires within 60 seconds', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'stale-jwt',
          expires_at: nowSec + 10,
        },
      },
    });
    mockRefreshSession.mockResolvedValue({
      data: { session: { access_token: 'fresh-jwt' } },
      error: null,
    });

    const token = await getFreshAccessToken();
    expect(token).toBe('fresh-jwt');
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
  });

  it('retries once with a refreshed token when fetch returns 401', async () => {
    const futureSec = Math.floor(Date.now() / 1000) + 3600;
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'initial-jwt',
          expires_at: futureSec,
        },
      },
    });
    mockRefreshSession.mockResolvedValue({
      data: { session: { access_token: 'refreshed-jwt' } },
      error: null,
    });

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Expired' }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'CONNECTED' }), { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await fetchWithFreshAuth('/api/whatsapp/status', { cache: 'no-store' });
    expect(res?.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[0][1].headers as Headers).get('Authorization')).toBe('Bearer initial-jwt');
    expect((fetchMock.mock.calls[1][1].headers as Headers).get('Authorization')).toBe('Bearer refreshed-jwt');
  });

  it('clears local dead session and returns null when session refresh fails', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockRefreshSession.mockResolvedValue({ data: { session: null }, error: new Error('No session') });
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await fetchWithFreshAuth('/api/whatsapp/status');
    expect(res).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('clears local dead session when retry after refresh still fails with 401 (session_not_found)', async () => {
    const futureSec = Math.floor(Date.now() / 1000) + 3600;
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: 'revoked-jwt', expires_at: futureSec } },
    });
    mockRefreshSession.mockResolvedValue({
      data: { session: { access_token: 'still-bad-jwt' } },
      error: null,
    });

    const fetchMock = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ error: 'Auth session missing!' }), { status: 401 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await fetchWithFreshAuth('/api/whatsapp/status');
    expect(res?.status).toBe(401);
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
