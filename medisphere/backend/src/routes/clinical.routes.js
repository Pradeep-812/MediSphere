const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate, requireRole } = require('../middleware/auth.middleware');
const ctrl = require('../controllers/clinical.controller');

const router = express.Router();

const cdssSchema = z.object({
  body: z.object({
    patientId: z.string().trim().min(1).optional(),
    medications: z.array(z.string().trim().min(1).max(80)).min(1, 'provide at least one medication').max(20),
  }).passthrough(),
});

router.get('/summary/:patientId', authenticate, requireRole('DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN'), ctrl.patientSummary);
router.post('/cdss/check', authenticate, requireRole('DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN'), validate(cdssSchema), ctrl.cdssCheck);

module.exports = router;
