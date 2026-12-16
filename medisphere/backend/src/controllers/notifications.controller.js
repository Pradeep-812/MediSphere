const zod = require('zod');
const notificationsService = require('../services/notifications.service');
const asyncHandler = require('../utils/asyncHandler');
const { validate } = require('../middleware/validate.middleware');

exports.listMine = asyncHandler(async (req, res) => {
  res.json(await notificationsService.listMine(req.user, req.query));
});

exports.markRead = asyncHandler(async (req, res) => {
  res.json({ notification: await notificationsService.markRead(req.params.id, req.user) });
});

exports.markAllRead = asyncHandler(async (req, res) => {
  res.json(await notificationsService.markAllRead(req.user));
});

exports.clearRead = asyncHandler(async (req, res) => {
  res.json(await notificationsService.clearRead(req.user));
});

const reminderSchema = zod.object({
  body: zod.object({
    channel: zod.string().max(30).optional(),
    recipient: zod.string().max(60).optional(),
    message: zod.string().min(1).max(300),
  }),
});

exports.requestReminder = [
  validate(reminderSchema),
  asyncHandler(async (req, res) => {
    res.status(202).json(await notificationsService.requestChannelReminder(req.user, req.body));
  }),
];
