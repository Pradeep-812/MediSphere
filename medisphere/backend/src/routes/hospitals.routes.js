const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate, requireRole } = require('../middleware/auth.middleware');
const ctrl = require('../controllers/hospitals.controller');

const router = express.Router();

const hospitalSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(200),
    address: z.string().trim().max(300).optional(),
    city: z.string().trim().max(120).optional(),
    state: z.string().trim().max(120).optional(),
    phone: z.string().trim().max(30).optional(),
    email: z.string().email().optional(),
  }),
});

const specialtySchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(120),
    description: z.string().max(500).optional(),
  }),
});

router.get('/hospitals', ctrl.listHospitals);
router.post('/hospitals', authenticate, requireRole('ADMIN', 'HOSPITAL_ADMIN'), validate(hospitalSchema), ctrl.createHospital);
router.get('/specialties', ctrl.listSpecialties);
router.post('/specialties', authenticate, requireRole('ADMIN', 'HOSPITAL_ADMIN'), validate(specialtySchema), ctrl.createSpecialty);

module.exports = router;
