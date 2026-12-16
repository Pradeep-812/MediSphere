const express = require('express');
const z = require('zod');

const { validate } = require('../middleware/validate.middleware');
const { authenticate, requireRole } = require('../middleware/auth.middleware');
const { uploadLimiter } = require('../middleware/rateLimit.middleware');
const { singleImage, singleDoc, handleMulterError } = require('../middleware/upload.middleware');
const ctrl = require('../controllers/ai.controller');
const { submitTriage } = require('../controllers/patients.controller');

const router = express.Router();

const CLINICAL_ROLES = ['DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN'];

const triageSchema = z.object({
  body: z.object({
    symptoms: z.string().trim().min(3, 'describe your symptoms (min 3 characters)').max(4000),
    age: z.coerce.number().int().min(0).max(120).optional(),
    durationDays: z.coerce.number().int().min(0).max(3650).optional(),
    severity: z.enum(['mild', 'moderate', 'severe']).optional(),
    additionalNotes: z.string().max(2000).optional(),
  }).passthrough(),
});

const askSchema = z.object({
  body: z.object({
    question: z.string().trim().min(1).max(2000),
    context: z.any().optional(),
  }).passthrough(),
});

const reviewSchema = z.object({
  body: z.object({
    decision: z.enum(['CONFIRMED', 'OVERRULED']).optional(),
    notes: z.string().trim().max(500).optional(),
    escalate: z.boolean().optional(),
  }).passthrough().refine((b) => b.escalate || b.decision, {
    message: 'Provide decision CONFIRMED or OVERRULED, or set escalate true',
  }),
});

router.post('/injury/analyze', uploadLimiter, authenticate, singleImage('file'), handleMulterError, ctrl.analyzeInjury);
router.post('/jaundice/analyze', uploadLimiter, authenticate, singleImage('file'), handleMulterError, ctrl.analyzeJaundice);
router.post('/prescription/analyze', uploadLimiter, authenticate, singleImage('file'), handleMulterError, ctrl.analyzePrescription);
router.post('/diagnostics/uploads', uploadLimiter, authenticate, singleDoc('file'), handleMulterError, ctrl.uploadDiagnostic);
router.post('/photos', uploadLimiter, authenticate, singleImage('file'), handleMulterError, ctrl.uploadPhoto);
router.get('/photos', authenticate, ctrl.listMyPhotos);

router.post('/triage', authenticate, validate(triageSchema), submitTriage);
router.post('/assistant/ask', authenticate, validate(askSchema), ctrl.askAssistant);

router.get('/results', authenticate, ctrl.listResults);
router.get('/results/:id', authenticate, ctrl.getResult);

router.get('/review-queue', authenticate, requireRole(...CLINICAL_ROLES), ctrl.listQueue);
router.get('/images/:id/file', authenticate, ctrl.scanFile);
router.get('/images/:id', authenticate, ctrl.imageDetail);
router.post('/images/:id/review', authenticate, requireRole(...CLINICAL_ROLES), validate(reviewSchema), ctrl.reviewImage);

module.exports = router;
