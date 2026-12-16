const maternalService = require('../services/maternal.service');
const asyncHandler = require('../utils/asyncHandler');

exports.createPregnancy = asyncHandler(async (req, res) => {
  res.status(201).json(await maternalService.createPregnancy(req.user, req.body));
});

exports.listPregnancies = asyncHandler(async (req, res) => {
  res.json(await maternalService.listPregnancies(req.user, req.query));
});

exports.myPregnancy = asyncHandler(async (req, res) => {
  res.json(await maternalService.myPregnancy(req.user));
});

exports.recordVisit = asyncHandler(async (req, res) => {
  res.status(201).json(await maternalService.recordVisit(req.user, req.params.id, req.body));
});

exports.concludePregnancy = asyncHandler(async (req, res) => {
  res.json(await maternalService.concludePregnancy(req.user, req.params.id, req.body));
});
