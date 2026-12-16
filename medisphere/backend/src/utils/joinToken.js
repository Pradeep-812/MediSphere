const crypto = require('crypto');
const config = require('../config');

/* Stateless, short-lived join tokens for telemedicine rooms.
 * Format: base64url(JSON payload) + '.' + base64url(HMAC-SHA256).
 * Verify never throws — callers decide how to surface failure reasons. */

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

function sign(data) {
  return crypto
    .createHmac('sha256', config.jwtSecret)
    .update(data)
    .digest('base64url');
}

function issue({ sessionId, userId, role, ttlMinutes = 30 }) {
  const payload = {
    sid: sessionId,
    uid: userId,
    role,
    exp: Math.floor(Date.now() / 1000) + ttlMinutes * 60,
  };
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

function verify(token) {
  if (typeof token !== 'string' || token.length < 10) {
    return { ok: false, reason: 'MALFORMED' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'MALFORMED' };

  const expected = sign(parts[0]);
  const a = Buffer.from(parts[1]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'BAD_SIGNATURE' };
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'MALFORMED' };
  }
  if (!payload || typeof payload.exp !== 'number') {
    return { ok: false, reason: 'MALFORMED' };
  }
  if (payload.exp * 1000 < Date.now()) {
    return { ok: false, reason: 'EXPIRED', data: payload };
  }
  return { ok: true, data: payload };
}

module.exports = { issue, verify };
