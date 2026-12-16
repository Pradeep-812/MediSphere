const jwtUtils = require('../utils/jwt');
const ApiError = require('../utils/ApiError');

function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer (.+)$/i);
  const token = match ? match[1] : (req.query && req.query.token) || '';
  if (!token) {
    return next(ApiError.unauthorized('AUTH_TOKEN_MISSING', 'Provide a Bearer token'));
  }
  try {
    const payload = jwtUtils.verify(token);
    req.user = { id: payload.sub, role: payload.role, name: payload.name };
    return next();
  } catch (err) {
    return next(ApiError.unauthorized('AUTH_TOKEN_INVALID', err.message));
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(ApiError.unauthorized('AUTH_REQUIRED'));
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden('FORBIDDEN_ROLE', `Requires one of: ${roles.join(', ')}`));
    }
    return next();
  };
}

module.exports = { authenticate, requireRole };
