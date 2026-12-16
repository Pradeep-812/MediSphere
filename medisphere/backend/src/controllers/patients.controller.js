const patientsService = require('../services/patients.service');
const triageEngine = require('../rules/triageEngine');
const asyncHandler = require('../utils/asyncHandler');

exports.getMyProfile = asyncHandler(async (req, res) => {
  res.json(await patientsService.getMine(req.user.id));
});

exports.updateMyProfile = asyncHandler(async (req, res) => {
  const profile = await patientsService.updateMine(req.user.id, req.body);
  res.json({ profile });
});

exports.addHistoryEntry = asyncHandler(async (req, res) => {
  const entry = await patientsService.addHistoryEntry(req.user.id, req.body);
  res.status(201).json({ entry });
});

exports.listHistory = asyncHandler(async (req, res) => {
  res.json({ entries: await patientsService.listHistory(req.user.id) });
});

exports.listPatients = asyncHandler(async (req, res) => {
  res.json(await patientsService.listForStaff(req.user, req.query));
});

exports.patientSummary = asyncHandler(async (req, res) => {
  res.json(await patientsService.patientSummary(req.user, req.params.id));
});

exports.myVitals = asyncHandler(async (req, res) => {
  const entries = await patientsService.listHistory(req.user.id);
  const vitals = entries
    .filter((entry) => entry.type === 'VITAL')
    .slice(0, 50)
    .map((entry) => ({
      id: entry.id,
      title: entry.title,
      value: entry.value,
      recordedAt: entry.recordedAt ? entry.recordedAt.toISOString() : entry.createdAt.toISOString(),
    }));
  res.json({
    vitals,
    note: 'Vitals are stored as VITAL entries in your health history.',
  });
});

exports.myOverview = asyncHandler(async (req, res) => {
  res.json(await patientsService.getMyOverview(req.user));
});

exports.submitTriage = asyncHandler(async (req, res) => {
  let patientProfileId = null;
  if (req.user.role === 'PATIENT') {
    const { getDb } = require('../config/database');
    const profile = await getDb().patientProfile.findUnique({ where: { userId: req.user.id } });
    patientProfileId = profile ? profile.id : null;
  }
  const result = await triageEngine.runTriage(req.body, req.user, patientProfileId);
  res.status(201).json({
    ...result,
    disclaimer:
      'This triage check applies deterministic safety rules. It is not a diagnosis. If you feel your situation is an emergency, contact emergency services immediately.',
  });
});
