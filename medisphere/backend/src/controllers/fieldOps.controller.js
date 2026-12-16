const fieldOpsService = require('../services/fieldOps.service');
const asyncHandler = require('../utils/asyncHandler');

exports.createHousehold = asyncHandler(async (req, res) => {
  res.status(201).json(await fieldOpsService.createHousehold(req.user, req.body));
});

exports.listHouseholds = asyncHandler(async (req, res) => {
  res.json(await fieldOpsService.listHouseholds(req.user));
});

exports.checkIn = asyncHandler(async (req, res) => {
  res.status(201).json(await fieldOpsService.checkIn(req.user, req.body));
});

exports.checkOut = asyncHandler(async (req, res) => {
  res.json(await fieldOpsService.checkOut(req.params.id, req.user, req.body));
});

exports.listVisits = asyncHandler(async (req, res) => {
  res.json(await fieldOpsService.listMyVisits(req.user, req.query));
});
