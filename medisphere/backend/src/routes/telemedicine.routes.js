const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');
const ctrl = require('../controllers/telemedicine.controller');

const router = express.Router();

const createSchema = z.object({
  body: z.object({
    appointmentId: z.string().min(1, 'appointmentId is required'),
  }),
});

router.use(authenticate);

router.post('/sessions', validate(createSchema), ctrl.createSession);
router.get('/sessions/:id', ctrl.getSession);
router.post('/sessions/:id/join', ctrl.joinSession);
router.post('/sessions/:id/end', ctrl.endSession);

module.exports = router;
