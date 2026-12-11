import { randomBytes } from 'node:crypto';
import {
  INVALID_FEEDBACK_LINK_MESSAGE,
  MAX_FEEDBACK_MESSAGE_LENGTH,
  buildRateLimitBucketKey,
  hashFeedbackToken,
  isValidFeedbackTokenFormat,
  sanitizeFeedbackMessage,
  timingSafeHashEqual,
  validateFeedbackPayloadStructure,
  validateSameOriginCsrf,
  verifyRatingsMatchSnapshot,
} from './feedbackSecurity';

function makeValidToken(): string {
  return randomBytes(32)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

describe('feedbackSecurity', () => {
  const validTechId = '11111111-1111-4111-8111-111111111111';
  const secondTechId = '22222222-2222-4222-8222-222222222222';

  test('validates 32-byte URL-safe token format and rejects malformed tokens', () => {
    const token = makeValidToken();
    expect(isValidFeedbackTokenFormat(token)).toBe(true);
    expect(isValidFeedbackTokenFormat('short')).toBe(false);
    expect(isValidFeedbackTokenFormat('bad token with spaces and $pecial!')).toBe(false);
    expect(isValidFeedbackTokenFormat(null)).toBe(false);
  });

  test('hashes tokens deterministically and compares in constant time', () => {
    const token = makeValidToken();
    const h1 = hashFeedbackToken(token);
    const h2 = hashFeedbackToken(token);
    const hOther = hashFeedbackToken(makeValidToken());

    expect(h1).toHaveLength(64);
    expect(timingSafeHashEqual(h1, h2)).toBe(true);
    expect(timingSafeHashEqual(h1, hOther)).toBe(false);
    expect(timingSafeHashEqual(h1, 'short')).toBe(false);
  });

  test('rate-limit bucket keys never expose raw IPs or tokens', () => {
    const ipKey = buildRateLimitBucketKey('ip', '203.0.113.45');
    expect(ipKey.startsWith('ip:')).toBe(true);
    expect(ipKey).not.toContain('203.0.113.45');
  });

  test('rejects unknown top-level and nested keys', () => {
    const token = makeValidToken();
    const res = validateFeedbackPayloadStructure({
      token,
      experience_rating: 5,
      technician_ratings: [{ technician_id: validTechId, rating: 5 }],
      status: 'submitted',
    });
    expect(res.ok).toBe(false);

    const nestedRes = validateFeedbackPayloadStructure({
      token,
      experience_rating: 5,
      technician_ratings: [{ technician_id: validTechId, rating: 5, admin_response: 'hack' }],
    });
    expect(nestedRes.ok).toBe(false);
  });

  test('rejects invalid rating bounds and non-integers', () => {
    const token = makeValidToken();
    for (const bad of [0, 6, 4.5, '5', null]) {
      const res = validateFeedbackPayloadStructure({
        token,
        experience_rating: bad,
        technician_ratings: [{ technician_id: validTechId, rating: 5 }],
      });
      expect(res.ok).toBe(false);
    }
  });

  test('triggers neutral invalid message when honeypot field is filled', () => {
    const res = validateFeedbackPayloadStructure({
      token: makeValidToken(),
      experience_rating: 5,
      technician_ratings: [{ technician_id: validTechId, rating: 5 }],
      website: 'https://spam.example.com',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.isHoneypot).toBe(true);
      expect(res.error).toBe(INVALID_FEEDBACK_LINK_MESSAGE);
    }
  });

  test('sanitizes control chars and enforces 1000-char max length', () => {
    const clean = sanitizeFeedbackMessage('Great work!\u0000\u0007\r\nFast repair.');
    expect(clean).toEqual({ ok: true, value: 'Great work!\nFast repair.' });

    const tooLong = sanitizeFeedbackMessage('x'.repeat(MAX_FEEDBACK_MESSAGE_LENGTH + 1));
    expect(tooLong.ok).toBe(false);
  });

  test('verifies ratings match snapshot technicians strictly (no extra, no missing)', () => {
    const okResult = verifyRatingsMatchSnapshot(
      [
        { technician_id: validTechId, rating: 5 },
        { technician_id: secondTechId, rating: 4 },
      ],
      [validTechId, secondTechId]
    );
    expect(okResult.ok).toBe(true);

    const missingTech = verifyRatingsMatchSnapshot(
      [{ technician_id: validTechId, rating: 5 }],
      [validTechId, secondTechId]
    );
    expect(missingTech.ok).toBe(false);

    const foreignTech = verifyRatingsMatchSnapshot(
      [{ technician_id: '33333333-3333-4333-8333-333333333333', rating: 5 }],
      [validTechId]
    );
    expect(foreignTech.ok).toBe(false);

    expect(verifyRatingsMatchSnapshot([], []).ok).toBe(true);
  });

  test('enforces CSRF header and same-origin checks', () => {
    expect(
      validateSameOriginCsrf({
        requestHost: 'admin.digitalsolution.in',
        originHeader: 'https://admin.digitalsolution.in',
        refererHeader: null,
        csrfHeader: '1',
      }).ok
    ).toBe(true);

    expect(
      validateSameOriginCsrf({
        requestHost: 'admin.digitalsolution.in',
        originHeader: 'https://evil.example.com',
        refererHeader: null,
        csrfHeader: '1',
      }).ok
    ).toBe(false);

    expect(
      validateSameOriginCsrf({
        requestHost: 'admin.digitalsolution.in',
        originHeader: 'https://admin.digitalsolution.in',
        refererHeader: null,
        csrfHeader: null,
      }).ok
    ).toBe(false);
  });
});
