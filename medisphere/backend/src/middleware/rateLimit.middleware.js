const { rateLimit } = require('express-rate-limit');

const jsonMessage = {
  error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down and try again shortly.' },
};

const baseOptions = {
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: jsonMessage,
};

const generalLimiter = rateLimit({ ...baseOptions, windowMs: 15 * 60 * 1000, limit: 300 });
const authLimiter = rateLimit({ ...baseOptions, windowMs: 15 * 60 * 1000, limit: 20 });
const uploadLimiter = rateLimit({ ...baseOptions, windowMs: 15 * 60 * 1000, limit: 40 });

module.exports = { generalLimiter, authLimiter, uploadLimiter };
