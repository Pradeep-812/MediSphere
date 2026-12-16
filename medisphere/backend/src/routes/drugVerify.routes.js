const express = require('express');
const ctrl = require('../controllers/drugVerify.controller');

const router = express.Router();

router.post('/verify', ctrl.verify);
router.get('/registry', ctrl.registry);
router.get('/incidents', ctrl.incidents);

module.exports = router;
