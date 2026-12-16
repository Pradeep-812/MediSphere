const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate, requireRole } = require('../middleware/auth.middleware');
const ctrl = require('../controllers/healthIds.controller');

const router = express.Router();

const linkSchema = z.object({
  body: z.object({
    abhaNumber: z.string().trim().min(1),
    mobile: z.string().trim().regex(/^\d{10}$/, 'mobile must be a 10-digit number').optional(),
  }).passthrough(),
});

router.post('/abha', authenticate, requireRole('PATIENT'), validate(linkSchema), ctrl.link);
router.get('/me', authenticate, ctrl.myHealthId);

module.exports = router;
