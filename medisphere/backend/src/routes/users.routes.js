const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');
const ctrl = require('../controllers/users.controller');

const router = express.Router();

const updateSelfSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().max(30).optional(),
  }),
});

router.get('/me', authenticate, ctrl.getMe);
router.patch('/me', authenticate, validate(updateSelfSchema), ctrl.updateMe);

module.exports = router;
