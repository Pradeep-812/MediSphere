const doctorRepo = require('../repositories/doctor.repository');
const appointmentRepo = require('../repositories/appointment.repository');
const availabilityService = require('./availability.service');
const notificationRepo = require('../repositories/notification.repository');
const auditLogRepo = require('../repositories/auditLog.repository');
const ApiError = require('../utils/ApiError');
const { getDb } = require('../config/database');

function toAppointmentDto(appointment) {
  return {
    id: appointment.id,
    status: appointment.status,
    mode: appointment.mode,
    date: appointment.scheduledAt.toISOString().slice(0, 10),
    time: availabilityService.formatSlotLabel(
      appointment.scheduledAt.getUTCHours(),
      appointment.scheduledAt.getUTCMinutes()
    ),
    scheduledAt: appointment.scheduledAt.toISOString(),
    durationMinutes: appointment.durationMin,
    reason: appointment.reason,
    doctor: {
      id: appointment.doctor.id,
      name: appointment.doctor.user.name,
      specialtyName: appointment.doctor.specialty ? appointment.doctor.specialty.name : null,
    },
    patient: {
      id: appointment.patient.id,
      name: appointment.patient.user.name,
    },
    triageResultId: appointment.triageResultId || null,
    urgencyLevel: appointment.urgencyLevel || null,
    urgencyCategory: appointment.urgencyCategory || null,
    hasTelemedicineSession: Boolean(appointment.session),
    createdAt: appointment.createdAt.toISOString(),
  };
}

async function resolvePatientProfile(actor) {
  if (actor.role !== 'PATIENT') {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'Only patients book appointments through this endpoint');
  }
  let profile = await getDb().patientProfile.findUnique({ where: { userId: actor.id } });
  if (!profile) profile = await getDb().patientProfile.create({ data: { userId: actor.id } });
  return profile;
}

async function validateSlot(doctor, scheduledAt, requestedMode) {
  const dateStr = scheduledAt.toISOString().slice(0, 10);
  const timeLabel = availabilityService.formatSlotLabel(
    scheduledAt.getUTCHours(),
    scheduledAt.getUTCMinutes()
  );

  const weekday = scheduledAt.getUTCDay();
  const windows = (await doctorRepo.listAvailability(doctor.id)).filter(
    (window) =>
      window.dayOfWeek === weekday &&
      (!requestedMode || window.mode === requestedMode || requestedMode === 'ANY')
  );

  const { start, end } = availabilityService.dayBounds(dateStr);
  const leaves = await doctorRepo.listLeaves(doctor.id, start, end);
  if (leaves.length > 0) throw ApiError.conflict('DOCTOR_ON_LEAVE', 'The doctor is on leave that day');
  if (windows.length === 0) {
    throw ApiError.badRequest('SLOT_OUTSIDE_AVAILABILITY', `The doctor does not consult at ${timeLabel} UTC on this day`);
  }

  for (const window of windows) {
    const [startH, startM] = window.startTime.split(':').map(Number);
    const [endH, endM] = window.endTime.split(':').map(Number);
    const minutes = scheduledAt.getUTCHours() * 60 + scheduledAt.getUTCMinutes();
    const windowStart = startH * 60 + startM;
    const windowEnd = endH * 60 + endM;
    if (minutes >= windowStart && (minutes - windowStart) % (window.slotMinutes || 30) === 0 && minutes < windowEnd) {
      return window;
    }
  }
  throw ApiError.badRequest('SLOT_MISALIGNED', `Slot ${timeLabel} does not align with the doctor's schedule`);
}

async function book({ actor, doctorId, date, time, mode, reason, triageResultId }) {
  const patient = await resolvePatientProfile(actor);

  const doctor = await doctorRepo.findById(doctorId);
  if (!doctor || !doctor.user.isActive) throw ApiError.notFound('DOCTOR_NOT_FOUND');
  if (doctor.verificationStatus !== 'VERIFIED') {
    throw ApiError.conflict('DOCTOR_NOT_VERIFIED', 'This doctor is not yet accepting bookings');
  }

  const scheduledAt = availabilityService.buildScheduledAt(date, time);
  await validateSlot(doctor, scheduledAt, mode || null);

  let triageLink = null;
  if (triageResultId) {
    const triage = await getDb().triageResult.findUnique({
      where: { id: String(triageResultId) },
      select: { id: true, userId: true, patientId: true, level: true, riskCategory: true },
    });
    if (!triage || (triage.userId !== actor.id && triage.patientId !== patient.id)) {
      throw ApiError.badRequest('INVALID_TRIAGE_LINK', 'Triage result not found for your account');
    }
    triageLink = { id: triage.id, level: triage.level, category: triage.riskCategory };
  }

  const slotKey = `${doctor.id}:${scheduledAt.toISOString()}`;

  const appointment = await getDb().$transaction(
    async (tx) => {
      const clash = await tx.appointment.findUnique({ where: { slotKey } });
      if (clash && ['PENDING', 'CONFIRMED', 'COMPLETED'].includes(clash.status)) {
        throw ApiError.conflict('SLOT_TAKEN', 'That slot was just booked by someone else. Please pick another.');
      }

      return tx.appointment.create({
        data: {
          patientId: patient.id,
          doctorId: doctor.id,
          scheduledAt,
          durationMin: 30,
          mode: mode || 'IN_PERSON',
          status: 'PENDING',
          reason: reason ? String(reason).slice(0, 500) : null,
          createdById: actor.id,
          slotKey,
          triageResultId: triageLink ? triageLink.id : null,
          urgencyLevel: triageLink ? triageLink.level : null,
          urgencyCategory: triageLink ? triageLink.category : null,
        },
      });
    },
    { isolationLevel: 'Serializable', timeout: 10000 }
  );

  await notificationRepo.createMany([
    {
      userId: actor.id,
      title: 'Booking request sent',
      body: `Your request for ${doctor.user.name} on ${date} ${time} (${appointment.mode}) is awaiting the doctor's confirmation.`,
      relatedType: 'APPOINTMENT',
      relatedId: appointment.id,
    },
    {
      userId: doctor.userId,
      title: 'New booking request',
      body: `${actor.name} requested ${date} ${time}${reason ? ` - ${reason}` : ''}. Accept or decline it from your queue.${
        triageLink ? ` Linked triage: ${triageLink.level}.` : ''
      }`,
      relatedType: 'APPOINTMENT',
      relatedId: appointment.id,
    },
  ]);

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'APPOINTMENT_BOOKED',
    entityType: 'Appointment',
    entityId: appointment.id,
    metaJson: { doctorId: doctor.id, scheduledAt: scheduledAt.toISOString() },
  });

  const full = await appointmentRepo.findById(appointment.id);
  return toAppointmentDto(full);
}

async function listMine(actor, filters = {}) {
  if (actor.role === 'PATIENT') {
    const profile = await getDb().patientProfile.findUnique({ where: { userId: actor.id } });
    if (!profile) return { appointments: [] };
    const rows = await appointmentRepo.listForPatient(profile.id, filters);
    return { appointments: rows.map(toAppointmentDto) };
  }

  if (actor.role === 'DOCTOR') {
    const doctor = await getDb().doctorProfile.findUnique({ where: { userId: actor.id } });
    if (!doctor) return { appointments: [] };
    const rows = await appointmentRepo.listForDoctor(doctor.id, filters);
    return { appointments: rows.map(toAppointmentDto) };
  }

  if (actor.role === 'ADMIN' || actor.role === 'HOSPITAL_ADMIN') {
    const rows = await getDb().appointment.findMany({
      where: filters.statuses ? { status: { in: filters.statuses } } : {},
      include: {
        patient: { include: { user: { select: { id: true, name: true, email: true } } } },
        doctor: { include: { user: { select: { id: true, name: true } }, specialty: true } },
        session: true,
      },
      orderBy: { scheduledAt: 'asc' },
      take: 200,
    });
    return { appointments: rows.map(toAppointmentDto) };
  }

  throw ApiError.forbidden('FORBIDDEN_ROLE', 'ASHA worker appointment views arrive in a later phase');
}

async function getByIdForActor(appointmentId, actor) {
  const appointment = await appointmentRepo.findById(appointmentId);
  if (!appointment) throw ApiError.notFound('APPOINTMENT_NOT_FOUND');

  const allowed =
    actor.role === 'ADMIN' ||
    actor.role === 'HOSPITAL_ADMIN' ||
    (actor.role === 'DOCTOR' && appointment.doctor.userId === actor.id) ||
    (actor.role === 'PATIENT' && appointment.patient.userId === actor.id);
  if (!allowed) throw ApiError.forbidden('FORBIDDEN_RESOURCE');

  return toAppointmentDto(appointment);
}

async function cancel(appointmentId, actor, reasonText) {
  const appointment = await appointmentRepo.findById(appointmentId);
  if (!appointment) throw ApiError.notFound('APPOINTMENT_NOT_FOUND');

  const allowed =
    (actor.role === 'PATIENT' && appointment.patient.userId === actor.id) ||
    (actor.role === 'DOCTOR' && appointment.doctor.userId === actor.id) ||
    actor.role === 'ADMIN';
  if (!allowed) throw ApiError.forbidden('FORBIDDEN_RESOURCE');

  if (!['PENDING', 'CONFIRMED'].includes(appointment.status)) {
    throw ApiError.conflict('NOT_CANCELLABLE', `A ${appointment.status} appointment cannot be cancelled`);
  }

  const updated = await appointmentRepo.update(appointment.id, {
    status: 'CANCELLED',
    cancelledAt: new Date(),
    cancelReason: reasonText ? String(reasonText).slice(0, 300) : null,
    slotKey: null,
  });
  await deactivateSessions(appointment.id);

  await notificationRepo.createMany([
    {
      userId: appointment.patient.userId,
      title: 'Appointment cancelled',
      body: `Your ${appointment.scheduledAt.toISOString().slice(0, 10)} appointment with ${appointment.doctor.user.name} was cancelled${reasonText ? `: ${reasonText}` : '.'}`,
      relatedType: 'APPOINTMENT',
      relatedId: appointment.id,
    },
    {
      userId: appointment.doctor.userId,
      title: 'Appointment cancelled',
      body: `${appointment.patient.user.name}'s ${appointment.scheduledAt.toISOString().slice(0, 10)} slot was cancelled.`,
      relatedType: 'APPOINTMENT',
      relatedId: appointment.id,
    },
  ]);

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'APPOINTMENT_CANCELLED',
    entityType: 'Appointment',
    entityId: appointment.id,
    metaJson: { role: actor.role },
  });

  return toAppointmentDto(updated);
}

async function reschedule(appointmentId, actor, { date, time }) {
  const appointment = await appointmentRepo.findById(appointmentId);
  if (!appointment) throw ApiError.notFound('APPOINTMENT_NOT_FOUND');

  const allowed =
    (actor.role === 'PATIENT' && appointment.patient.userId === actor.id) ||
    (actor.role === 'DOCTOR' && appointment.doctor.userId === actor.id);
  if (!allowed) throw ApiError.forbidden('FORBIDDEN_RESOURCE');

  if (!['PENDING', 'CONFIRMED'].includes(appointment.status)) {
    throw ApiError.conflict('NOT_RESCHEDULABLE', `A ${appointment.status} appointment cannot be rescheduled`);
  }

  const doctor = await doctorRepo.findById(appointment.doctorId);
  const scheduledAt = availabilityService.buildScheduledAt(date, time);
  await validateSlot(doctor, scheduledAt, appointment.mode);

  const newSlotKey = `${doctor.id}:${scheduledAt.toISOString()}`;

  const updated = await getDb().$transaction(
    async (tx) => {
      if (newSlotKey !== appointment.slotKey) {
        const clash = await tx.appointment.findUnique({ where: { slotKey: newSlotKey } });
        if (clash && ['PENDING', 'CONFIRMED', 'COMPLETED'].includes(clash.status)) {
          throw ApiError.conflict('SLOT_TAKEN', 'That new slot is already taken. Pick another.');
        }
      }
      return tx.appointment.update({
        where: { id: appointment.id },
        data: { scheduledAt, slotKey: newSlotKey },
      });
    },
    { isolationLevel: 'Serializable', timeout: 10000 }
  );

  await notificationRepo.createMany([
    {
      userId: appointment.patient.userId,
      title: 'Appointment rescheduled',
      body: `Your appointment with ${doctor.user.name} moved to ${date} ${time}.`,
      relatedType: 'APPOINTMENT',
      relatedId: appointment.id,
    },
    {
      userId: appointment.doctor.userId,
      title: 'Appointment rescheduled',
      body: `${appointment.patient.user.name} moved their visit to ${date} ${time}.`,
      relatedType: 'APPOINTMENT',
      relatedId: appointment.id,
    },
  ]);

  const full = await appointmentRepo.findById(updated.id);
  return toAppointmentDto(full);
}

const ALLOWED_STATUS_TRANSITIONS = {
  COMPLETED: ['PENDING', 'CONFIRMED'],
  NO_SHOW: ['PENDING', 'CONFIRMED'],
  CONFIRMED: ['PENDING'],
};

async function setStatus(appointmentId, actor, nextStatus) {
  const appointment = await appointmentRepo.findById(appointmentId);
  if (!appointment) throw ApiError.notFound('APPOINTMENT_NOT_FOUND');

  const allowed =
    (actor.role === 'DOCTOR' && appointment.doctor.userId === actor.id) ||
    actor.role === 'ADMIN';
  if (!allowed) throw ApiError.forbidden('FORBIDDEN_RESOURCE', 'Only the treating doctor or an admin can update status');

  const fromStatuses = ALLOWED_STATUS_TRANSITIONS[nextStatus];
  if (!fromStatuses) {
    throw ApiError.badRequest('INVALID_STATUS', `status must be one of: ${Object.keys(ALLOWED_STATUS_TRANSITIONS).join(', ')}`);
  }
  if (!fromStatuses.includes(appointment.status)) {
    throw ApiError.conflict(
      'INVALID_TRANSITION',
      `Cannot move a ${appointment.status} appointment to ${nextStatus}`
    );
  }

  const updated = await appointmentRepo.update(appointment.id, { status: nextStatus });

  await notificationRepo.createMany([
    {
      userId: appointment.patient.userId,
      title: `Appointment ${nextStatus.toLowerCase().replace('_', ' ')}`,
      body: `Your ${appointment.scheduledAt.toISOString().slice(0, 10)} visit with ${appointment.doctor.user.name} is now ${nextStatus}.`,
      relatedType: 'APPOINTMENT',
      relatedId: appointment.id,
    },
    {
      userId: appointment.doctor.userId,
      title: `Visit marked ${nextStatus.toLowerCase().replace('_', ' ')}`,
      body: `${appointment.patient.user.name}'s ${appointment.scheduledAt.toISOString().slice(0, 10)} slot was marked ${nextStatus}.`,
      relatedType: 'APPOINTMENT',
      relatedId: appointment.id,
    },
  ]);

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'APPOINTMENT_STATUS_CHANGED',
    entityType: 'Appointment',
    entityId: appointment.id,
    metaJson: { from: appointment.status, to: nextStatus },
  });

  return toAppointmentDto(updated);
}

async function requireOwnerDoctorOrAdmin(appointment, actor) {
  const allowed =
    (actor.role === 'DOCTOR' && appointment.doctor.userId === actor.id) ||
    actor.role === 'ADMIN';
  if (!allowed) {
    throw ApiError.forbidden(
      'FORBIDDEN_RESOURCE',
      'Only the treating doctor or an admin can manage this appointment'
    );
  }
}

function deactivateSessions(appointmentId) {
  return getDb().telemedicineSession.updateMany({
    where: { appointmentId, status: { in: ['SCHEDULED', 'LIVE'] } },
    data: { status: 'CANCELLED', endedAt: new Date() },
  });
}

async function acceptAppointment(appointmentId, actor) {
  const appointment = await appointmentRepo.findById(appointmentId);
  if (!appointment) throw ApiError.notFound('APPOINTMENT_NOT_FOUND');
  requireOwnerDoctorOrAdmin(appointment, actor);

  if (appointment.status !== 'PENDING') {
    throw ApiError.conflict(
      'INVALID_TRANSITION',
      `Only pending requests can be accepted (current status: ${appointment.status})`
    );
  }

  const updated = await appointmentRepo.update(appointment.id, { status: 'CONFIRMED' });
  const when = `${updated.scheduledAt.toISOString().slice(0, 10)} ${availabilityService.formatSlotLabel(
    updated.scheduledAt.getUTCHours(),
    updated.scheduledAt.getUTCMinutes()
  )}`;

  await notificationRepo.createMany([
    {
      userId: updated.patient.userId,
      title: 'Appointment confirmed',
      body: `${updated.doctor.user.name} accepted your visit on ${when} (${updated.mode}).`,
      relatedType: 'APPOINTMENT',
      relatedId: updated.id,
    },
    {
      userId: updated.doctor.userId,
      title: 'Visit confirmed',
      body: `You confirmed ${updated.patient.user.name} for ${when}.`,
      relatedType: 'APPOINTMENT',
      relatedId: updated.id,
    },
  ]);

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'APPOINTMENT_ACCEPTED',
    entityType: 'Appointment',
    entityId: updated.id,
    metaJson: { scheduledAt: updated.scheduledAt.toISOString() },
  });

  return toAppointmentDto(updated);
}

async function rejectAppointment(appointmentId, actor, reason) {
  const appointment = await appointmentRepo.findById(appointmentId);
  if (!appointment) throw ApiError.notFound('APPOINTMENT_NOT_FOUND');
  requireOwnerDoctorOrAdmin(appointment, actor);

  if (!['PENDING', 'CONFIRMED'].includes(appointment.status)) {
    throw ApiError.conflict(
      'INVALID_TRANSITION',
      `Only pending or confirmed visits can be declined (current status: ${appointment.status})`
    );
  }
  if (appointment.status === 'COMPLETED') {
    throw ApiError.conflict('INVALID_TRANSITION', 'Completed visits cannot be declined');
  }

  const updated = await appointmentRepo.update(appointment.id, {
    status: 'CANCELLED',
    cancelledAt: new Date(),
    cancelReason: reason
      ? `DECLINED: ${String(reason).slice(0, 280)}`
      : 'DECLINED_BY_DOCTOR',
    slotKey: null,
  });
  await deactivateSessions(appointment.id);
  const when = updated.scheduledAt.toISOString().slice(0, 16).replace('T', ' ');

  await notificationRepo.createMany([
    {
      userId: updated.patient.userId,
      title: 'Visit request declined',
      body: `${updated.doctor.user.name} declined the ${when} UTC visit.${
        reason ? ` Reason: ${String(reason).slice(0, 200)}` : ''
      } The slot is free again — you can book another time.`,
      relatedType: 'APPOINTMENT',
      relatedId: updated.id,
    },
    {
      userId: updated.doctor.userId,
      title: 'Request declined',
      body: `You declined ${updated.patient.user.name}'s ${when} UTC visit.`,
      relatedType: 'APPOINTMENT',
      relatedId: updated.id,
    },
  ]);

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'APPOINTMENT_REJECTED',
    entityType: 'Appointment',
    entityId: updated.id,
    metaJson: { reason: reason || null, previousStatus: appointment.status },
  });

  return toAppointmentDto(updated);
}

module.exports = {
  book,
  listMine,
  getByIdForActor,
  cancel,
  reschedule,
  setStatus,
  acceptAppointment,
  rejectAppointment,
  toAppointmentDto,
};
