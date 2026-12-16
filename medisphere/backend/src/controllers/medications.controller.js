const medicationsService = require('../services/medications.service');
const asyncHandler = require('../utils/asyncHandler');

exports.listMine = asyncHandler(async (req, res) => {
  res.json(await medicationsService.listMine(req.user));
});

exports.addMine = asyncHandler(async (req, res) => {
  res.status(201).json({ medication: await medicationsService.addMine(req.user, req.body) });
});

exports.toggleToday = asyncHandler(async (req, res) => {
  res.json(await medicationsService.toggleToday(req.user, req.params.id, req.body));
});

exports.deactivate = asyncHandler(async (req, res) => {
  res.json(await medicationsService.deactivate(req.user, req.params.id));
});
