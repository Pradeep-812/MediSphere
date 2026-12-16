const notificationRepo = require('../repositories/notification.repository');
const logger = require('../utils/logger');
const { getDb } = require('../config/database');

/* Idempotent reminder generation for CONFIRMED appointments:
 *   REMINDER_24H — created on the first sweep after the visit is <= 24h away
 *   REMINDER_1H  — same, at the 1h threshold
 * Existence is checked via Notification.kind + relatedId, so sweeps can run
 * as often as desired (and recover missed windows after downtime) without
 * ever duplicating a reminder. */

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

async function ensureReminder(appointment, kind, leadLabel) {
  const existing = await notificationRepo.countForKind(kind, appointment.id);
  if (existing > 0) return 0;

  const whenLabel = `${appointment.scheduledAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  await notificationRepo.createMany([
    {
      userId: appointment.patient.userId,
      channel: 'IN_APP',
      status: 'QUEUED',
      kind,
      relatedType: 'APPOINTMENT',
      relatedId: appointment.id,
      title: `Appointment reminder (${leadLabel})`,
      body: `Your visit with ${appointment.doctor.user.name} is scheduled for ${whenLabel}.`,
    },
    {
      userId: appointment.doctor.userId,
      channel: 'IN_APP',
      status: 'QUEUED',
      kind,
      relatedType: 'APPOINTMENT',
      relatedId: appointment.id,
      title: `Upcoming visit (${leadLabel})`,
      body: `${appointment.patient.user.name} is expected at ${whenLabel}.`,
    },
  ]);
  return 2;
}

async function runReminderSweep() {
  const now = Date.now();
  const appointments = await getDb().appointment.findMany({
    where: {
      status: 'CONFIRMED',
      scheduledAt: { gt: new Date(now), lte: new Date(now + DAY_MS) },
    },
    include: {
      patient: { include: { user: { select: { name: true } } } },
      doctor: { include: { user: { select: { name: true } } } },
    },
  });

  let created = 0;
  for (const appointment of appointments) {
    const msToStart = appointment.scheduledAt.getTime() - now;
    if (msToStart <= DAY_MS) created += await ensureReminder(appointment, 'REMINDER_24H', '24 hours');
    if (msToStart <= HOUR_MS) created += await ensureReminder(appointment, 'REMINDER_1H', '1 hour');
  }
  return created;
}

function startRemindersWorker() {
  const intervalSeconds = Math.max(15, Number(process.env.REMINDER_INTERVAL_SECONDS) || 60);
  let inFlight = false;
  const timer = setInterval(async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      const created = await runReminderSweep();
      if (created > 0) logger.info(`Reminder sweep created ${created} notification(s)`);
    } catch (err) {
      logger.warn(`Reminder sweep failed: ${err.message}`);
    } finally {
      inFlight = false;
    }
  }, intervalSeconds * 1000);
  if (typeof timer.unref === 'function') timer.unref();
  logger.info(`Reminders worker started (sweep every ${intervalSeconds}s)`);
  return () => clearInterval(timer);
}

module.exports = { runReminderSweep, startRemindersWorker };
