const hospitalsService = require('../services/hospitals.service');
const asyncHandler = require('../utils/asyncHandler');

exports.listHospitals = asyncHandler(async (req, res) => {
  res.json(await hospitalsService.listHospitals());
});

exports.createHospital = asyncHandler(async (req, res) => {
  const hospital = await hospitalsService.createHospital(req.user, req.body);
  res.status(201).json({ hospital });
});

exports.listSpecialties = asyncHandler(async (req, res) => {
  res.json(await hospitalsService.listSpecialties());
});

exports.createSpecialty = asyncHandler(async (req, res) => {
  const specialty = await hospitalsService.createSpecialty(req.user, req.body);
  res.status(201).json({ specialty });
});
