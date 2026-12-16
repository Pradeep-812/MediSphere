const crypto = require('crypto');
const appointmentRepo = require('../repositories/appointment.repository');
const notificationRepo = require('../repositories/notification.repository');
const auditLogRepo = require('../repositories/auditLog.repository');
const ApiError = require('../utils/ApiError');
const joinToken = require('../utils/joinToken');
const { getDb } = require('../config/database');

function canManage(appointment, actor) {
  return (
    actor.role === 'ADMIN' ||
    (actor.role === 'DOCTOR' && appointment.doctor.userId === actor.id) ||
    (actor.role === 'PATIENT' && appointment.patient.userId === actor.id)
  );
}

async function createSession(actor, appointmentId) {
  const appointment = await appointmentRepo.findById(appointmentId);
  if (!appointment) throw ApiError.notFound('APPOINTMENT_NOT_FOUND');
  if (!canManage(appointment, actor)) throw ApiError.forbidden('FORBIDDEN_RESOURCE');
  if (appointment.mode !== 'VIDEO') {
    throw ApiError.badRequest('NOT_VIDEO_APPOINTMENT', 'Telemedicine sessions require a VIDEO appointment');
  }
  if (appointment.status !== 'CONFIRMED') {
    throw ApiError.conflict(
      'APPOINTMENT_NOT_CONFIRMED',
      `Video rooms open once the doctor confirms the visit (current status: ${appointment.status})`
    );
  }

  const existing = await getDb().telemedicineSession.findUnique({ where: { appointmentId } });
  if (existing && existing.status !== 'CANCELLED') return existing;

  const session = await getDb().telemedicineSession.upsert({
    where: { appointmentId },
    update: { status: 'SCHEDULED', endedAt: null },
    create: {
      appointmentId,
      roomId: crypto.randomBytes(12).toString('hex'),
      provider: 'jitsi-demo',
      status: 'SCHEDULED',
    },
  });

  await notificationRepo.createMany([
    {
      userId: appointment.patient.userId,
      title: 'Video consultation ready',
      body: `A secure room was created for your ${appointment.scheduledAt.toISOString().slice(0, 10)} video visit.`,
      relatedType: 'TELEMEDICINE_SESSION',
      relatedId: session.id,
    },
    {
      userId: appointment.doctor.userId,
      title: 'Video consultation ready',
      body: `Room created for ${appointment.patient.user.name}'s video visit.`,
      relatedType: 'TELEMEDICINE_SESSION',
      relatedId: session.id,
    },
  ]);

  return session;
}

async function getSession(sessionId, actor) {
  const session = await getDb().telemedicineSession.findUnique({ where: { id: sessionId } });
  if (!session) throw ApiError.notFound('SESSION_NOT_FOUND');
  const appointment = await appointmentRepo.findById(session.appointmentId);
  if (!appointment) throw ApiError.notFound('APPOINTMENT_NOT_FOUND');
  if (!canManage(appointment, actor)) throw ApiError.forbidden('FORBIDDEN_RESOURCE');
  return { session, appointment };
}

const JOIN_TTL_MINUTES = 30;

async function joinSession(sessionId, actor) {
  const { session, appointment } = await getSession(sessionId, actor);
  if (session.status === 'ENDED' || session.status === 'CANCELLED') {
    throw ApiError.conflict('SESSION_ENDED', 'This consultation is no longer active');
  }
  if (appointment.status !== 'CONFIRMED') {
    throw ApiError.conflict(
      'APPOINTMENT_NOT_CONFIRMED',
      `Video visits unlock once the appointment is confirmed (current status: ${appointment.status})`
    );
  }

  const token = joinToken.issue({
    sessionId: session.id,
    userId: actor.id,
    role: actor.role,
    ttlMinutes: JOIN_TTL_MINUTES,
  });

  const now = new Date();
  const patch = { status: session.status === 'SCHEDULED' ? 'LIVE' : session.status };
  if (!session.startedAt) patch.startedAt = now;
  if (actor.id === appointment.patient.userId && !session.patientJoinedAt) patch.patientJoinedAt = now;
  if (actor.id === appointment.doctor.userId && !session.doctorJoinedAt) patch.doctorJoinedAt = now;
  await getDb().telemedicineSession.update({ where: { id: session.id }, data: patch });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'TELEMEDICINE_JOIN_TOKEN_ISSUED',
    entityType: 'TelemedicineSession',
    entityId: session.id,
    metaJson: { role: actor.role, ttlMinutes: JOIN_TTL_MINUTES },
  });

  return {
    sessionId: session.id,
    provider: session.provider,
    joinUrl: `https://meet.jit.si/medisphere-${session.roomId}`,
    joinToken: token,
    expiresAt: new Date(Date.now() + JOIN_TTL_MINUTES * 60000).toISOString(),
    demoProvider: true,
    note:
      'MediSphere verified your identity and issued a 30-minute join token before releasing this URL. The demo Jitsi transport cannot itself enforce per-user access — a signed-token video provider replaces it in production.',
    appointment: {
      id: appointment.id,
      scheduledAt: appointment.scheduledAt.toISOString(),
      doctor: appointment.doctor.user.name,
      patient: appointment.patient.user.name,
    },
  };
}

async function endSession(sessionId, actor) {
  const { session } = await getSession(sessionId, actor);
  if (session.status === 'ENDED') return session;
  return getDb().telemedicineSession.update({
    where: { id: session.id },
    data: { status: 'ENDED', endedAt: new Date() },
  });
}

module.exports = { createSession, getSession, joinSession, endSession };
