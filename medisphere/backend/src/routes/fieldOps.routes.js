const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate, requireRole } = require('../middleware/auth.middleware');
const ctrl = require('../controllers/fieldOps.controller');

const router = express.Router();

router.use(authenticate, requireRole('ASHA_WORKER', 'ADMIN'));

const householdSchema = z.object({
  body: z.object({
    headName: z.string().trim().min(2, 'household head name is required').max(120),
    phone: z.string().trim().max(20).optional(),
    village: z.string().trim().max(120).optional(),
    address: z.string().trim().max(300).optional(),
    rationCategory: z.enum(['BPL', 'APL', 'ANTODAYA', 'NONE']).optional(),
    gpsLat: z.coerce.number().min(-90).max(90).optional(),
    gpsLng: z.coerce.number().min(-180).max(180).optional(),
  }).passthrough(),
});

const checkinSchema = z.object({
  body: z.object({
    householdId: z.string().trim().min(1).optional(),
    type: z.enum(['ANC', 'PNC', 'VACCINATION', 'GENERAL']).optional(),
    notes: z.string().trim().max(1000).optional(),
    gpsLat: z.coerce.number({ invalid_type_error: 'gpsLat must be a number' }).min(-90).max(90),
    gpsLng: z.coerce.number({ invalid_type_error: 'gpsLng must be a number' }).min(-180).max(180),
  }).passthrough(),
});

const checkoutSchema = z.object({
  body: z.object({
    notes: z.string().trim().max(1000).optional(),
    systolic: z.coerce.number().int().min(50).max(300).optional(),
    diastolic: z.coerce.number().int().min(30).max(200).optional(),
    hemoglobin: z.coerce.number().min(2).max(25).optional(),
    weightKg: z.coerce.number().min(1).max(400).optional(),
    dangerSymptoms: z.string().trim().max(300).optional(),
  }).passthrough(),
});

router.post('/households', validate(householdSchema), ctrl.createHousehold);
router.get('/households', ctrl.listHouseholds);
router.post('/checkins', validate(checkinSchema), ctrl.checkIn);
router.post('/visits/:id/checkout', validate(checkoutSchema), ctrl.checkOut);
router.get('/visits', ctrl.listVisits);

module.exports = router;
