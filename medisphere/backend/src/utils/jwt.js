const jwt = require('jsonwebtoken');
const config = require('../config');

function sign(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

function verify(token) {
  try {
    return jwt.verify(token, config.jwtSecret);
  } catch (err) {
    const wrapped = new Error('Invalid or expired token');
    wrapped.code = 'JWT_INVALID';
    throw wrapped;
  }
}

function signForUser(user) {
  return sign({ sub: user.id, role: user.role, name: user.name });
}

module.exports = { sign, verify, signForUser };
