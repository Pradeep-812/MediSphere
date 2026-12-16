const express = require('express');
const { z } = require('zod');

const { authenticate, requireRole } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const ctrl = require('../controllers/maternal.controller');

const router = express.Router();

router.use(authenticate);

const createPregnancySchema = z.object({
  body: z.object({
    patientId: z.string().min(1),
    lmpDate: z.string().datetime().optional(),
    eddDate: z.string().datetime().optional(),
    gravida: z.number().int().min(0).max(20).optional(),
    para: z.number().int().min(0).max(20).optional(),
  }),
});

const visitSchema = z.object({
  body: z.object({
    visitType: z.enum(['ANC', 'PNC']),
    systolic: z.number().int().min(50).max(300).optional(),
    diastolic: z.number().int().min(30).max(200).optional(),
    weightKg: z.number().min(20).max(300).optional(),
    hemoglobin: z.number().min(1).max(25).optional(),
    notes: z.string().max(2000).optional(),
  }),
});

const concludeSchema = z.object({
  body: z.object({
    deliveredAt: z.string().datetime().optional(),
  }),
});

router.get('/pregnancies/mine', requireRole('PATIENT'), ctrl.myPregnancy);
router.get('/pregnancies', requireRole('DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN', 'ASHA_WORKER'), ctrl.listPregnancies);
router.post('/pregnancies', requireRole('DOCTOR', 'ADMIN'), validate(createPregnancySchema), ctrl.createPregnancy);
router.post(
  '/pregnancies/:id/visits',
  requireRole('DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN', 'ASHA_WORKER'),
  validate(visitSchema),
  ctrl.recordVisit
);
router.post('/pregnancies/:id/conclude', requireRole('DOCTOR', 'ADMIN'), validate(concludeSchema), ctrl.concludePregnancy);

module.exports = router;
