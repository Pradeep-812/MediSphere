const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');
const ctrl = require('../controllers/doctors.controller');
const portalCtrl = require('../controllers/doctorPortal.controller');

const publicRouter = express.Router();

publicRouter.get('/', ctrl.search);
publicRouter.get('/search', ctrl.search);
publicRouter.get('/nearby', ctrl.nearby);
publicRouter.get('/:id', ctrl.getOne);

const portalRouter = express.Router();
portalRouter.use(authenticate);

const profilePatchSchema = z.object({
  body: z.object({
    bio: z.string().max(2000).optional(),
    experienceYears: z.number().int().min(0).max(80).optional(),
    consultationFee: z.number().min(0).nullable().optional(),
    languages: z.array(z.string()).optional(),
  }),
});

const availabilityCreateSchema = z.object({
  body: z.object({
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'startTime must be HH:MM (24h)'),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'endTime must be HH:MM (24h)'),
    slotMinutes: z.coerce.number().int().min(5).max(240).optional(),
    mode: z.enum(['IN_PERSON', 'VIDEO']).optional(),
  }),
});

const availabilityPatchSchema = z.object({
  body: z
    .object({
      dayOfWeek: z.coerce.number().int().min(0).max(6),
      startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      slotMinutes: z.coerce.number().int().min(5).max(240),
      mode: z.enum(['IN_PERSON', 'VIDEO']),
      isActive: z.boolean(),
    })
    .partial(),
});

const leaveSchema = z.object({
  body: z.object({
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be YYYY-MM-DD'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be YYYY-MM-DD'),
    reason: z.string().max(300).optional(),
  }),
});

portalRouter.get('/queue', ctrl.clinicalQueue);
portalRouter.get('/stats', portalCtrl.stats);

portalRouter.get('/me', portalCtrl.getMyProfile);
portalRouter.patch('/me', validate(profilePatchSchema), portalCtrl.updateMyProfile);

portalRouter.get('/availability', portalCtrl.listAvailability);
portalRouter.post('/availability', validate(availabilityCreateSchema), portalCtrl.addAvailability);
portalRouter.patch('/availability/:id', validate(availabilityPatchSchema), portalCtrl.updateAvailability);
portalRouter.delete('/availability/:id', portalCtrl.removeAvailability);

portalRouter.get('/leaves', portalCtrl.listLeaves);
portalRouter.post('/leaves', validate(leaveSchema), portalCtrl.createLeave);
portalRouter.delete('/leaves/:id', portalCtrl.removeLeave);

module.exports = { publicRouter, portalRouter };
