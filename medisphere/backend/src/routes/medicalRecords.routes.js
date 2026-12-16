const express = require('express');
const { z } = require('zod');

const { authenticate, requireRole } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const { uploadLimiter } = require('../middleware/rateLimit.middleware');
const { singleDoc, handleMulterError } = require('../middleware/upload.middleware');
const ctrl = require('../controllers/medicalRecords.controller');
const recordsService = require('../services/medicalRecords.service');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.use(authenticate);

const prescriptionSchema = z.object({
  body: z.object({
    patientId: z.string().min(1),
    title: z.string().max(200).optional(),
    notes: z.string().min(3).max(5000),
    recordDate: z.string().datetime().optional(),
  }),
});

const createPrescriptionHandler = asyncHandler(async (req, res) => {
  const record = await recordsService.createPrescription({ actor: req.user, ...req.body });
  res.status(201).json({ record });
});

const labsHandler = asyncHandler(async (req, res) => {
  const records = await recordsService.listByType(req.user, req.params.patientId || req.query.patientId, ['LAB_REPORT']);
  res.json({ labs: records });
});

router.get('/entry/:id/download', ctrl.downloadRecord);
router.get('/entry/:id', ctrl.getRecord);

router.post('/uploads', uploadLimiter, singleDoc('file'), handleMulterError, ctrl.uploadRecord);
router.post('/notes', ctrl.createNote);

router.post('/prescriptions', requireRole('DOCTOR', 'ADMIN'), validate(prescriptionSchema), createPrescriptionHandler);

router.get('/prescriptions', ctrl.listPrescriptions);
router.get('/prescriptions/:patientId', ctrl.listPrescriptions);

router.get('/labs', labsHandler);
router.get('/labs/:patientId', labsHandler);

router.get('/:patientId?', ctrl.listRecords);

module.exports = router;
