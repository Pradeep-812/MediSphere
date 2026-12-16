const express = require('express');
const { z } = require('zod');

const { authenticate, requireRole } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const ctrl = require('../controllers/medications.controller');

const router = express.Router();

router.use(authenticate);

const addSchema = z.object({
  body: z.object({
    name: z.string().min(1).max(120),
    dosage: z.string().max(80).optional(),
    instruction: z.string().max(160).optional(),
  }),
});

const toggleSchema = z.object({
  body: z.object({
    taken: z.boolean(),
  }),
});

router.get('/mine', requireRole('PATIENT'), ctrl.listMine);
router.post('/', requireRole('PATIENT'), validate(addSchema), ctrl.addMine);
router.post('/:id/toggle', requireRole('PATIENT'), validate(toggleSchema), ctrl.toggleToday);
router.delete('/:id', requireRole('PATIENT'), ctrl.deactivate);

module.exports = router;
