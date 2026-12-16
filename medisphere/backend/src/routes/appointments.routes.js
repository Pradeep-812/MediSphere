const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate, requireRole } = require('../middleware/auth.middleware');
const ctrl = require('../controllers/appointments.controller');

const router = express.Router();

const availabilitySchema = z.object({
  query: z.object({
    doctor: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
    mode: z.string().optional(),
  }).passthrough(),
});

const bookSchema = z.object({
  body: z.object({
    doctor: z.string().min(1, 'doctor id is required'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
    time: z.string().min(1, 'time is required (e.g. "10:30 AM" or "14:00")'),
    mode: z.enum(['IN_PERSON', 'VIDEO', 'in-person', 'online']).optional(),
    reason: z.string().max(500).optional(),
    triageResultId: z.string().max(64).optional(),
  }).passthrough(),
});

const listSchema = z.object({
  query: z.object({
    status: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
  }).passthrough(),
});

const cancelSchema = z.object({
  body: z.object({ reason: z.string().max(300).optional() }).passthrough(),
});

const statusSchema = z.object({
  body: z.object({
    status: z.enum(['COMPLETED', 'NO_SHOW', 'CONFIRMED']),
  }),
});

const rescheduleSchema = z.object({
  body: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
    time: z.string().min(1, 'time is required'),
  }),
});

router.get('/availability', validate(availabilitySchema), ctrl.getAvailability);

router.post('/', authenticate, requireRole('PATIENT'), validate(bookSchema), ctrl.book);

router.get('/', authenticate, validate(listSchema), ctrl.listMine);
router.get('/:id', authenticate, ctrl.getOne);

router.post('/:id/cancel', authenticate, validate(cancelSchema), ctrl.cancel);
router.post(
  '/:id/status',
  authenticate,
  requireRole('DOCTOR', 'ADMIN'),
  validate(statusSchema),
  ctrl.setStatus
);
const rejectSchema = z.object({
  body: z.object({ reason: z.string().max(300).optional() }).passthrough(),
});
router.post('/:id/accept', authenticate, requireRole('DOCTOR', 'ADMIN'), ctrl.accept);
router.post(
  '/:id/reject',
  authenticate,
  requireRole('DOCTOR', 'ADMIN'),
  validate(rejectSchema),
  ctrl.reject
);
router.post(
  '/:id/reschedule',
  authenticate,
  requireRole('PATIENT', 'DOCTOR'),
  validate(rescheduleSchema),
  ctrl.reschedule
);

module.exports = router;
