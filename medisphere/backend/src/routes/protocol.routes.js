const express = require('express');
const ctrl = require('../controllers/protocol.controller');

const router = express.Router();

router.post('/encode', ctrl.encode);
router.post('/decode', ctrl.decode);
router.get('/packets', ctrl.packets);
router.get('/dictionary', ctrl.dictionary);

module.exports = router;
