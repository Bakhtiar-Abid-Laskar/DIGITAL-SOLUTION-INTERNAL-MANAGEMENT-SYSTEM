import {
  hasRecoveryTokenInUrl,
  isPublicRoute,
  shouldRedirectUnauthenticated,
} from './publicRoutes';

describe('publicRoutes guard (ISS-01)', () => {
  it('allows public routes when unauthenticated', () => {
    expect(isPublicRoute('/login')).toBe(true);
    expect(isPublicRoute('/login/')).toBe(true);
    expect(isPublicRoute('/reset-password')).toBe(true);
    expect(isPublicRoute('/feedback/abc-123-token')).toBe(true);
    expect(isPublicRoute('/api/feedback')).toBe(true);
    expect(isPublicRoute('/api/health')).toBe(true);
  });

  it('allows recovery links carrying ?code= or #access_token=', () => {
    expect(hasRecoveryTokenInUrl('?code=pkce-xyz', '')).toBe(true);
    expect(hasRecoveryTokenInUrl('', '#access_token=jwt123&type=recovery')).toBe(true);
    expect(isPublicRoute('/reset-password', '?code=pkce-xyz', '')).toBe(true);
    expect(shouldRedirectUnauthenticated('/reset-password', '', '#access_token=jwt123')).toBe(false);
    expect(shouldRedirectUnauthenticated('/', '?code=pkce-xyz', '')).toBe(false);
  });

  it('redirects protected admin/app routes when unauthenticated', () => {
    for (const path of ['/', '/jobs', '/jobs/123', '/sales', '/inventory', '/staff', '/salary', '/settings', '/settings/whatsapp']) {
      expect(isPublicRoute(path)).toBe(false);
      expect(shouldRedirectUnauthenticated(path)).toBe(true);
    }
  });
});
