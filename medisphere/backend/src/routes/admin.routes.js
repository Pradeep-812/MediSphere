const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate, requireRole } = require('../middleware/auth.middleware');
const ctrl = require('../controllers/admin.controller');

const router = express.Router();

const verificationSchema = z.object({
  body: z.object({
    decision: z.enum(['approve', 'reject']),
  }),
});

router.use(authenticate, requireRole('ADMIN', 'HOSPITAL_ADMIN'));

router.get('/stats', ctrl.stats);
router.get('/analytics/overview', ctrl.overview);
router.get('/analytics/appointments', ctrl.appointmentSeries);
router.get('/doctors/pending', ctrl.pendingDoctors);
router.patch('/doctors/:id/verification', validate(verificationSchema), ctrl.verifyDoctor);
router.get('/audit-logs', ctrl.auditLogs);
router.get('/audit-logs/export', ctrl.exportAuditLogs);

module.exports = router;
