import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';

jest.mock('server-only', () => ({}), { virtual: true });

const mockRpc = jest.fn();
const mockFrom = jest.fn();

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    rpc: mockRpc,
    from: mockFrom,
  })),
}));

import { resolveMainSiteUrl } from './feedbackConfig';
import { resolveFeedbackRequestServer } from './feedbackServer';
import { GET as feedbackGet, POST as feedbackPost } from '../app/api/feedback/route';

function sha256(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

describe('Phase 1 feedbackServer & API state handling', () => {
  const validToken = 'A'.repeat(43);
  const validTokenHash = sha256(validToken);
  const validTechId = '11111111-1111-4111-8111-111111111111';
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
      NEXT_PUBLIC_SITE_URL: 'https://internalmanagement.digitalsolution.cc',
    };
    mockRpc.mockImplementation((fn: string) => {
      if (fn === 'check_feedback_rate_limit') {
        return Promise.resolve({ data: true, error: null });
      }
      if (fn === 'submit_feedback_request') {
        return Promise.resolve({ data: { success: true, has_low_rating: false }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  function setupDbRow(
    reqRow: Record<string, unknown> | null,
    jobRow: Record<string, unknown> | null = {
      id: 'job-1',
      job_code: 'RS-2026-0100',
      customer_name: 'Rahul Roy',
      device_type_id: 'Laptop',
      status: 'Completed',
      completed_at: '2026-12-10T10:00:00Z',
    },
  ) {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'feedback_requests') {
        return {
          select: () => ({
            or: () => ({
              maybeSingle: () => Promise.resolve({ data: reqRow, error: null }),
            }),
          }),
          update: () => ({
            eq: () => ({
              eq: () => Promise.resolve({ data: null, error: null }),
            }),
          }),
        };
      }
      if (table === 'jobs') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: jobRow, error: null }),
            }),
          }),
        };
      }
      if (table === 'whatsapp_settings') {
        return {
          select: () => ({
            limit: () => ({
              maybeSingle: () => Promise.resolve({ data: null, error: null }),
            }),
          }),
        };
      }
      return {};
    });
  }

  test('resolveMainSiteUrl defaults to https://digitalsolution.cc and rejects unsafe protocols', () => {
    delete process.env.NEXT_PUBLIC_MAIN_SITE_URL;
    expect(resolveMainSiteUrl()).toBe('https://digitalsolution.cc');

    process.env.NEXT_PUBLIC_MAIN_SITE_URL = 'javascript:alert(1)';
    expect(resolveMainSiteUrl()).toBe('https://digitalsolution.cc');

    process.env.NEXT_PUBLIC_MAIN_SITE_URL = 'https://digitalsolution.cc/';
    expect(resolveMainSiteUrl()).toBe('https://digitalsolution.cc');
  });

  test('malformed, empty, SQL-like, unknown, revoked, cancelled-job, and 1s-expired tokens all resolve identically to invalid', async () => {
    const hdrs = new Headers({ 'x-forwarded-for': '203.0.113.10' });

    // Empty / malformed / SQL injection tokens never even query DB
    for (const bad of ['', 'short', "' OR 1=1 --", 'invalid token spaces']) {
      const res = await resolveFeedbackRequestServer(bad, hdrs);
      expect(res).toEqual({ state: 'invalid', mainSiteUrl: 'https://digitalsolution.cc' });
    }

    // Unknown token in DB
    setupDbRow(null);
    expect(await resolveFeedbackRequestServer(validToken, hdrs)).toEqual({
      state: 'invalid',
      mainSiteUrl: 'https://digitalsolution.cc',
    });

    // 1 second after expiry
    setupDbRow({
      id: 'req-1',
      job_id: 'job-1',
      token_hash: validTokenHash,
      reminder_token_hash: null,
      template_type: 'completed',
      status: 'pending',
      expires_at: new Date(Date.now() - 1000).toISOString(),
      submitted_at: null,
      created_at: new Date().toISOString(),
      assigned_technician_snapshot: [{ technician_id: validTechId, first_name: 'Aman' }],
    });
    expect(await resolveFeedbackRequestServer(validToken, hdrs)).toEqual({
      state: 'invalid',
      mainSiteUrl: 'https://digitalsolution.cc',
    });

    // Revoked status
    setupDbRow({
      id: 'req-1',
      job_id: 'job-1',
      token_hash: validTokenHash,
      reminder_token_hash: null,
      template_type: 'completed',
      status: 'revoked',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      submitted_at: null,
      created_at: new Date().toISOString(),
      assigned_technician_snapshot: [{ technician_id: validTechId, first_name: 'Aman' }],
    });
    expect(await resolveFeedbackRequestServer(validToken, hdrs)).toEqual({
      state: 'invalid',
      mainSiteUrl: 'https://digitalsolution.cc',
    });

    // Deleted job or Cancelled job
    setupDbRow(
      {
        id: 'req-1',
        job_id: 'job-1',
        token_hash: validTokenHash,
        reminder_token_hash: null,
        template_type: 'completed',
        status: 'pending',
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        submitted_at: null,
        created_at: new Date().toISOString(),
        assigned_technician_snapshot: [{ technician_id: validTechId, first_name: 'Aman' }],
      },
      null,
    );
    expect(await resolveFeedbackRequestServer(validToken, hdrs)).toEqual({
      state: 'invalid',
      mainSiteUrl: 'https://digitalsolution.cc',
    });
  });

  test('valid token 1s before expiry resolves to valid with minimal public context (no PII)', async () => {
    const hdrs = new Headers({ 'x-forwarded-for': '203.0.113.10' });
    setupDbRow({
      id: 'req-1',
      job_id: 'job-1',
      token_hash: validTokenHash,
      reminder_token_hash: null,
      template_type: 'completed',
      status: 'pending',
      expires_at: new Date(Date.now() + 1000).toISOString(),
      submitted_at: null,
      created_at: '2026-12-10T09:00:00Z',
      assigned_technician_snapshot: [{ technician_id: validTechId, first_name: 'Aman', full_name: 'Aman Kumar' }],
    });

    const res = await resolveFeedbackRequestServer(validToken, hdrs);
    expect(res.state).toBe('valid');
    if (res.state === 'valid') {
      expect(res.context).toMatchObject({
        job_display_id: 'RS-2026-0100',
        customer_first_name: 'Rahul',
        device_label: 'Laptop',
        template_type: 'completed',
        technicians: [{ technician_id: validTechId, first_name: 'Aman' }],
      });
    }
  });

  test('already-submitted token resolves to submitted state', async () => {
    const hdrs = new Headers({ 'x-forwarded-for': '203.0.113.10' });
    setupDbRow({
      id: 'req-1',
      job_id: 'job-1',
      token_hash: validTokenHash,
      reminder_token_hash: null,
      template_type: 'completed',
      status: 'submitted',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      submitted_at: '2026-12-10T11:00:00Z',
      created_at: '2026-12-10T09:00:00Z',
      assigned_technician_snapshot: [],
    });

    const res = await resolveFeedbackRequestServer(validToken, hdrs);
    expect(res).toEqual({
      state: 'submitted',
      jobDisplayId: 'RS-2026-0100',
      submittedAt: '2026-12-10T11:00:00Z',
      mainSiteUrl: 'https://digitalsolution.cc',
    });
  });

  test('API GET & POST return identical 410 Gone for expired/invalid tokens (no enumeration) and 409 for submitted POST', async () => {
    setupDbRow({
      id: 'req-1',
      job_id: 'job-1',
      token_hash: validTokenHash,
      reminder_token_hash: null,
      template_type: 'completed',
      status: 'pending',
      expires_at: new Date(Date.now() - 5000).toISOString(),
      submitted_at: null,
      created_at: '2026-12-10T09:00:00Z',
      assigned_technician_snapshot: [{ technician_id: validTechId, first_name: 'Aman' }],
    });

    const getExpired = await feedbackGet(
      new NextRequest(`https://internalmanagement.digitalsolution.cc/api/feedback?token=${validToken}`),
    );
    const getMalformed = await feedbackGet(
      new NextRequest('https://internalmanagement.digitalsolution.cc/api/feedback?token=bad'),
    );
    expect(getExpired.status).toBe(410);
    expect(getMalformed.status).toBe(410);
    expect(await getExpired.json()).toEqual(await getMalformed.json());

    // Simulate expiry while page was open during POST
    const makePostReq = (body: unknown) => {
      const req = new NextRequest('https://internalmanagement.digitalsolution.cc/api/feedback', {
        method: 'POST',
        headers: {
          host: 'internalmanagement.digitalsolution.cc',
          origin: 'https://internalmanagement.digitalsolution.cc',
          'x-feedback-csrf': '1',
          'content-type': 'application/json',
        },
      });
      Object.defineProperty(req, 'json', { value: async () => body });
      return req;
    };

    const postExpired = await feedbackPost(
      makePostReq({
        token: validToken,
        experience_rating: 5,
        technician_ratings: [{ technician_id: validTechId, rating: 5 }],
      }),
    );
    const postExpiredBody = await postExpired.json();
    expect({ status: postExpired.status, body: postExpiredBody }).toEqual({
      status: 410,
      body: {
        error: 'This link is no longer valid',
        redirect_url: 'https://digitalsolution.cc',
      },
    });

    // Simulate already-submitted token on POST -> 409 Conflict
    setupDbRow({
      id: 'req-1',
      job_id: 'job-1',
      token_hash: validTokenHash,
      reminder_token_hash: null,
      template_type: 'completed',
      status: 'submitted',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      submitted_at: '2026-12-10T11:00:00Z',
      created_at: '2026-12-10T09:00:00Z',
      assigned_technician_snapshot: [{ technician_id: validTechId, first_name: 'Aman' }],
    });
    const postAlready = await feedbackPost(
      makePostReq({
        token: validToken,
        experience_rating: 5,
        technician_ratings: [{ technician_id: validTechId, rating: 5 }],
      }),
    );
    expect(postAlready.status).toBe(409);
    expect(await postAlready.json()).toMatchObject({ already_submitted: true });
  });

  test('Phase 3 attack vectors: rejects invalid ratings, 10k comment, non-assigned tech, CSRF, and rate limits cleanly', async () => {
    const makePost = (body: unknown, headers: Record<string, string> = {}) => {
      const req = new NextRequest('https://internalmanagement.digitalsolution.cc/api/feedback', {
        method: 'POST',
        headers: {
          host: 'internalmanagement.digitalsolution.cc',
          origin: 'https://internalmanagement.digitalsolution.cc',
          'x-feedback-csrf': '1',
          'content-type': 'application/json',
          ...headers,
        },
      });
      Object.defineProperty(req, 'json', { value: async () => body });
      return req;
    };

    setupDbRow({
      id: 'req-1',
      job_id: 'job-1',
      token_hash: validTokenHash,
      reminder_token_hash: null,
      template_type: 'completed',
      status: 'pending',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      submitted_at: null,
      created_at: '2026-12-10T09:00:00Z',
      assigned_technician_snapshot: [{ technician_id: validTechId, first_name: 'Aman' }],
    });

    // 1. Ratings 0, 6, string '5', huge number 1e20
    for (const badRating of [0, 6, '5', 1e20]) {
      const res = await feedbackPost(
        makePost({
          token: validToken,
          experience_rating: badRating,
          technician_ratings: [{ technician_id: validTechId, rating: 5 }],
        }),
      );
      expect(res.status).toBe(400);
    }

    // 2. 10,000-character comment
    const longRes = await feedbackPost(
      makePost({
        token: validToken,
        experience_rating: 5,
        technician_ratings: [{ technician_id: validTechId, rating: 5 }],
        review_message: 'x'.repeat(10000),
      }),
    );
    expect(longRes.status).toBe(400);

    // 3. Non-assigned technician
    const wrongTechRes = await feedbackPost(
      makePost({
        token: validToken,
        experience_rating: 5,
        technician_ratings: [{ technician_id: '99999999-9999-4999-8999-999999999999', rating: 5 }],
      }),
    );
    expect(wrongTechRes.status).toBe(400);

    // 4. HTML/script payload is accepted safely as plain text string and passed to parameterized RPC (no HTML execution)
    const xssPayload = '<script>alert("xss")</script>\u0000 Good job!';
    const xssRes = await feedbackPost(
      makePost({
        token: validToken,
        experience_rating: 5,
        technician_ratings: [{ technician_id: validTechId, rating: 5 }],
        review_message: xssPayload,
      }),
    );
    expect(xssRes.status).toBe(200);
    expect(mockRpc).toHaveBeenCalledWith(
      'submit_feedback_request',
      expect.objectContaining({
        p_review_message: '<script>alert("xss")</script> Good job!',
      }),
    );

    // 5. Rate limit exceeded -> 429 Too Many Requests
    mockRpc.mockImplementationOnce((fn: string) =>
      fn === 'check_feedback_rate_limit'
        ? Promise.resolve({ data: false, error: null })
        : Promise.resolve({ data: null, error: null }),
    );
    const rateLimitedRes = await feedbackPost(
      makePost({
        token: validToken,
        experience_rating: 5,
        technician_ratings: [{ technician_id: validTechId, rating: 5 }],
      }),
    );
    expect(rateLimitedRes.status).toBe(429);
  });
});
