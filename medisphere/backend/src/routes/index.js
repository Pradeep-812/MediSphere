const express = require('express');

const healthCtrl = require('../controllers/health.controller');
const authRoutes = require('./auth.routes');
const usersRoutes = require('./users.routes');
const patientsRoutes = require('./patients.routes');
const doctorsRoutes = require('./doctors.routes');
const hospitalsRoutes = require('./hospitals.routes');
const appointmentsRoutes = require('./appointments.routes');
const aiRoutes = require('./ai.routes');
const recordsRoutes = require('./medicalRecords.routes');
const telemedicineRoutes = require('./telemedicine.routes');
const notificationsRoutes = require('./notifications.routes');
const adminRoutes = require('./admin.routes');
const clinicalRoutes = require('./clinical.routes');
const healthIdsRoutes = require('./healthIds.routes');
const fieldOpsRoutes = require('./fieldOps.routes');
const maternalRoutes = require('./maternal.routes');
const medicationsRoutes = require('./medications.routes');
const drugVerifyRoutes = require('./drugVerify.routes');
const protocolRoutes = require('./protocol.routes');

const router = express.Router();

router.get('/health', healthCtrl.check);

router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/patients', patientsRoutes);
router.use('/appointments', appointmentsRoutes);
router.use('/ai', aiRoutes);
router.use('/medical-records', recordsRoutes);
router.use('/reports', recordsRoutes);
router.use('/telemedicine', telemedicineRoutes);
router.use('/notifications', notificationsRoutes);
router.use('/admin', adminRoutes);
router.use('/clinical', clinicalRoutes);
router.use('/health-ids', healthIdsRoutes);
router.use('/field', fieldOpsRoutes);
router.use('/maternal', maternalRoutes);
router.use('/medications', medicationsRoutes);
router.use('/drug-verify', drugVerifyRoutes);
router.use('/protocol', protocolRoutes);
router.use('/', hospitalsRoutes);

router.use('/doctors', doctorsRoutes.publicRouter);
router.use('/doctor', doctorsRoutes.portalRouter);

module.exports = router;
