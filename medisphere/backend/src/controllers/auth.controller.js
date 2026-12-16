const authService = require('../services/auth.service');
const asyncHandler = require('../utils/asyncHandler');

exports.login = asyncHandler(async (req, res) => {
  res.json(await authService.login(req.body));
});

exports.register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.body);
  res.status(201).json(result);
});

exports.me = asyncHandler(async (req, res) => {
  res.json(await authService.me(req.user.id));
});

exports.logout = asyncHandler(async (req, res) => {
  res.json({ success: true, message: 'Token invalidated client-side; JWT logout is stateless until Phase 9 adds a denylist.' });
});

exports.requestPasswordReset = asyncHandler(async (req, res) => {
  res.json(await authService.requestPasswordReset(req.body.email));
});
