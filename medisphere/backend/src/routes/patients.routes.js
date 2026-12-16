const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth.middleware');
const patientsCtrl = require('../controllers/patients.controller');

const router = express.Router();

router.use(authenticate);

router.get('/me', requireRole('PATIENT'), patientsCtrl.getMyProfile);
router.get('/me/profile', requireRole('PATIENT'), patientsCtrl.getMyProfile);
router.get('/me/vitals', requireRole('PATIENT'), patientsCtrl.myVitals);
router.get('/me/overview', requireRole('PATIENT'), patientsCtrl.myOverview);
router.put('/me/profile', requireRole('PATIENT'), patientsCtrl.updateMyProfile);
router.post('/me/history', requireRole('PATIENT'), patientsCtrl.addHistoryEntry);
router.get('/me/history', requireRole('PATIENT'), patientsCtrl.listHistory);

router.get('/:id', requireRole('DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN'), patientsCtrl.patientSummary);
router.get('/', requireRole('DOCTOR', 'ADMIN', 'HOSPITAL_ADMIN'), patientsCtrl.listPatients);

module.exports = router;
