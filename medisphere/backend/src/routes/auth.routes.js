const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');
const { authLimiter } = require('../middleware/rateLimit.middleware');
const ctrl = require('../controllers/auth.controller');

const router = express.Router();

const loginSchema = z.object({
  body: z.object({
    identifier: z.string().trim().min(1, 'identifier is required').max(200),
    password: z.string().min(1, 'password is required').max(128),
  }).passthrough(),
});

const registerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().toLowerCase().email('a valid email is required'),
    username: z.string().trim().min(2).max(40).optional(),
    password: z.string().min(8, 'password must be at least 8 characters').max(128),
    role: z.string().optional(),
  }).passthrough(),
});

const passwordResetSchema = z.object({
  body: z.object({ email: z.string().trim().email() }),
});

router.post('/login', authLimiter, validate(loginSchema), ctrl.login);
router.post('/register', authLimiter, validate(registerSchema), ctrl.register);
router.post('/logout', ctrl.logout);
router.post('/password-reset', authLimiter, validate(passwordResetSchema), ctrl.requestPasswordReset);
router.get('/me', authenticate, ctrl.me);

module.exports = router;
