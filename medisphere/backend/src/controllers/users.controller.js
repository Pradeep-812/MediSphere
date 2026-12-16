const usersService = require('../services/users.service');
const asyncHandler = require('../utils/asyncHandler');

exports.getMe = asyncHandler(async (req, res) => {
  res.json(await usersService.getSelf(req.user.id));
});

exports.updateMe = asyncHandler(async (req, res) => {
  res.json(await usersService.updateSelf(req.user.id, req.body));
});
