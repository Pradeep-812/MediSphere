const doctorsService = require('../services/doctors.service');
const asyncHandler = require('../utils/asyncHandler');

exports.search = asyncHandler(async (req, res) => {
  res.json(await doctorsService.search(req.query));
});

exports.nearby = asyncHandler(async (req, res) => {
  res.json(await doctorsService.nearby(req.query));
});

exports.getOne = asyncHandler(async (req, res) => {
  res.json(await doctorsService.getById(req.params.id));
});

exports.clinicalQueue = asyncHandler(async (req, res) => {
  res.json(await doctorsService.clinicalQueue(req.user));
});
