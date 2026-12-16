const notificationRepo = require('../repositories/notification.repository');
const ApiError = require('../utils/ApiError');

async function listMine(actor, filters = {}) {
  const page = Number(filters.page) || 1;
  const take = Math.min(Number(filters.take) || 25, 100);
  const notifications = await notificationRepo.listForUser(actor.id, {
    unreadOnly: filters.unreadOnly === 'true',
    skip: (page - 1) * take,
    take,
  });
  const unreadCount = await notificationRepo.countUnread(actor.id);
  return { notifications, unreadCount };
}

async function markRead(notificationId, actor) {
  const notification = await notificationRepo.findById(notificationId);
  if (!notification) throw ApiError.notFound('NOTIFICATION_NOT_FOUND');
  if (notification.userId !== actor.id) throw ApiError.forbidden('FORBIDDEN_RESOURCE');
  if (!notification.readAt) {
    return notificationRepo.update(notificationId, { readAt: new Date(), status: 'READ' });
  }
  return notification;
}

async function pushToUser(userId, { title, body, relatedType, relatedId, kind }) {
  return notificationRepo.create({
    userId,
    title,
    body,
    ...(relatedType ? { relatedType, relatedId } : {}),
    ...(kind ? { kind } : {}),
  });
}

async function markAllRead(actor) {
  const result = await notificationRepo.markAllReadForUser(actor.id);
  return { updated: result.count };
}

async function clearRead(actor) {
  const result = await notificationRepo.deleteReadForUser(actor.id);
  return { deleted: result.count };
}

const CHANNEL_MAP = {
  'whatsapp-sms': 'SMS',
  sms: 'SMS',
  email: 'EMAIL',
};

/* Medication/visit reminders requested by the user are queued with their
 * chosen channel. Actual WhatsApp/SMS delivery is an external integration —
 * rows stay QUEUED and the response says so honestly. */
async function requestChannelReminder(actor, { channel = 'whatsapp-sms', recipient, message }) {
  const mapped = CHANNEL_MAP[String(channel).toLowerCase()] || 'SMS';
  const notification = await notificationRepo.create({
    userId: actor.id,
    channel: mapped,
    status: 'QUEUED',
    title: 'Reminder queued',
    body: `${String(message || 'MediSphere reminder').slice(0, 300)}${recipient ? ` (to ${String(recipient).slice(0, 60)})` : ''}`,
    relatedType: 'REMINDER_REQUEST',
    kind: 'CHANNEL_REMINDER',
  });
  return {
    queued: true,
    id: notification.id,
    channel: mapped,
    status: 'QUEUED',
    note:
      'Queued in MediSphere. Outbound WhatsApp/SMS dispatch requires a messaging provider and is not configured yet.',
  };
}

module.exports = { listMine, markRead, markAllRead, clearRead, requestChannelReminder, pushToUser };
