const express = require('express');
const ctrl = require('../controllers/notifications.controller');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

router.get('/mine', authenticate, ctrl.listMine);
router.post('/read-all', authenticate, ctrl.markAllRead);
router.delete('/read', authenticate, ctrl.clearRead);
router.post('/reminders', authenticate, ctrl.requestReminder);
router.patch('/:id/read', authenticate, ctrl.markRead);

module.exports = router;
