const healthIdsService = require('../services/healthIds.service');
const asyncHandler = require('../utils/asyncHandler');

exports.link = asyncHandler(async (req, res) => {
  res.json(await healthIdsService.linkAbha(req.user, req.body));
});

exports.myHealthId = asyncHandler(async (req, res) => {
  res.json(await healthIdsService.myHealthId(req.user));
});
