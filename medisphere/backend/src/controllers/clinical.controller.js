const clinicalService = require('../services/clinical.service');
const asyncHandler = require('../utils/asyncHandler');

exports.patientSummary = asyncHandler(async (req, res) => {
  res.json(await clinicalService.buildPatientSummary(req.user, req.params.patientId));
});

exports.cdssCheck = asyncHandler(async (req, res) => {
  res.json(
    await clinicalService.runCdssCheck(req.user, {
      patientId: req.body.patientId,
      medications: req.body.medications,
    })
  );
});
