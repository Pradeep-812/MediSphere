const recordsService = require('../services/medicalRecords.service');
const asyncHandler = require('../utils/asyncHandler');

exports.listRecords = asyncHandler(async (req, res) => {
  res.json(
    await recordsService.listRecords(
      req.user,
      req.params.patientId,
      { type: req.query.type }
    )
  );
});

exports.getRecord = asyncHandler(async (req, res) => {
  res.json({ record: await recordsService.getRecord(req.user, req.params.id) });
});

exports.uploadRecord = asyncHandler(async (req, res) => {
  const record = await recordsService.uploadRecord({
    actor: req.user,
    file: req.file,
    patientId: req.body.patientId,
    recordType: req.body.recordType || 'OTHER',
    title: req.body.title,
    notes: req.body.notes,
    recordDate: req.body.recordDate,
  });
  res.status(201).json({ record });
});

exports.createNote = asyncHandler(async (req, res) => {
  const record = await recordsService.createClinicalNote({
    actor: req.user,
    patientId: req.body.patientId,
    title: req.body.title,
    notes: req.body.notes,
    recordDate: req.body.recordDate,
  });
  res.status(201).json({ record });
});

exports.createPrescription = asyncHandler(async (req, res) => {
  const record = await recordsService.createPrescription({
    actor: req.user,
    patientId: req.body.patientId,
    title: req.body.title,
    notes: req.body.notes,
    recordDate: req.body.recordDate,
  });
  res.status(201).json({ record });
});

exports.listPrescriptions = asyncHandler(async (req, res) => {
  const records = await recordsService.listByType(req.user, req.params.patientId, ['PRESCRIPTION']);
  res.json({ prescriptions: records });
});

exports.downloadRecord = asyncHandler(async (req, res) => {
  const fileInfo = await recordsService.openFile(req.user, req.params.id);
  res.setHeader('Content-Type', fileInfo.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${fileInfo.fileName.replace(/["\\\r\n]/g, '_')}"`);
  res.sendFile(fileInfo.absolutePath);
});
