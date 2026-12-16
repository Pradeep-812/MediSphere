const doctorRepo = require('../repositories/doctor.repository');
const auditLogRepo = require('../repositories/auditLog.repository');
const { toDoctorDto } = require('./doctors.service');
const ApiError = require('../utils/ApiError');
const { getDb } = require('../config/database');

function ownDoctorOrThrow(userId) {
  return getDb().doctorProfile.findUnique({ where: { userId } });
}

async function requireDoctor(actor) {
  if (actor.role !== 'DOCTOR') {
    throw ApiError.forbidden('FORBIDDEN_ROLE', 'This endpoint is for doctors only');
  }
  const doctor = await getDb().doctorProfile.findUnique({ where: { userId: actor.id } });
  if (!doctor) throw ApiError.notFound('DOCTOR_PROFILE_MISSING', 'Create your doctor profile first');
  return doctor;
}

async function getMyProfile(actor) {
  const doctor = await requireDoctor(actor);
  const dto = toDoctorDto(await doctorRepo.findById(doctor.id));
  dto.verifiedAt = doctor.verifiedAt ? doctor.verifiedAt.toISOString() : null;
  dto.userId = actor.id;
  return dto;
}

async function updateMyProfile(actor, patch) {
  const doctor = await requireDoctor(actor);
  const data = {};
  if (patch.bio !== undefined) data.bio = String(patch.bio).slice(0, 2000);
  if (patch.experienceYears !== undefined) data.experienceYears = Number(patch.experienceYears);
  if (patch.consultationFee !== undefined) data.consultationFee = patch.consultationFee === null ? null : Number(patch.consultationFee);
  if (patch.languages !== undefined) {
    data.languages = Array.isArray(patch.languages)
      ? patch.languages.map((lang) => String(lang).trim().slice(0, 40)).filter(Boolean).slice(0, 12)
      : [];
  }

  const updated = await doctorRepo.update(doctor.id, data);
  await auditLogRepo.create({
    actorId: actor.id,
    action: 'DOCTOR_PROFILE_UPDATED',
    entityType: 'DoctorProfile',
    entityId: doctor.id,
    metaJson: { fields: Object.keys(data) },
  });
  return toDoctorDto(updated);
}

async function listAvailability(actor) {
  const doctor = await requireDoctor(actor);
  const rows = await doctorRepo.listAvailability(doctor.id);
  const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  return {
    availability: rows.map((row) => ({
      id: row.id,
      dayOfWeek: row.dayOfWeek,
      dayName: dayNames[row.dayOfWeek] || '?',
      startTime: row.startTime,
      endTime: row.endTime,
      slotMinutes: row.slotMinutes,
      mode: row.mode,
    })),
    timezone: 'UTC',
  };
}

async function addAvailability(actor, row) {
  const doctor = await requireDoctor(actor);

  const [startH, startM] = row.startTime.split(':').map(Number);
  const [endH, endM] = row.endTime.split(':').map(Number);
  if (startH * 60 + startM >= endH * 60 + endM) {
    throw ApiError.badRequest('INVALID_WINDOW', 'startTime must be before endTime');
  }

  const created = await doctorRepo.createAvailability(doctor.id, {
    dayOfWeek: row.dayOfWeek,
    startTime: row.startTime,
    endTime: row.endTime,
    slotMinutes: row.slotMinutes || 30,
    mode: row.mode || 'IN_PERSON',
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'AVAILABILITY_ADDED',
    entityType: 'DoctorAvailability',
    entityId: created.id,
  });

  return created;
}

async function updateAvailabilityWindow(actor, windowId, patch) {
  const doctor = await requireDoctor(actor);
  const existing = await doctorRepo.findAvailabilityById(windowId);
  if (!existing || existing.doctorId !== doctor.id) throw ApiError.notFound('AVAILABILITY_NOT_FOUND');

  const data = {};
  if (patch.dayOfWeek !== undefined) data.dayOfWeek = Number(patch.dayOfWeek);
  if (patch.startTime !== undefined) data.startTime = patch.startTime;
  if (patch.endTime !== undefined) data.endTime = patch.endTime;
  if (patch.slotMinutes !== undefined) data.slotMinutes = Number(patch.slotMinutes);
  if (patch.mode !== undefined) data.mode = patch.mode;
  if (patch.isActive !== undefined) data.isActive = Boolean(patch.isActive);

  const start = (data.startTime || existing.startTime).split(':').map(Number);
  const end = (data.endTime || existing.endTime).split(':').map(Number);
  if (start[0] * 60 + start[1] >= end[0] * 60 + end[1]) {
    throw ApiError.badRequest('INVALID_WINDOW', 'startTime must be before endTime');
  }

  return doctorRepo.updateAvailability(windowId, data);
}

async function removeAvailability(actor, windowId) {
  const doctor = await requireDoctor(actor);
  const existing = await doctorRepo.findAvailabilityById(windowId);
  if (!existing || existing.doctorId !== doctor.id) throw ApiError.notFound('AVAILABILITY_NOT_FOUND');
  await doctorRepo.deactivateAvailability(windowId);
  await auditLogRepo.create({
    actorId: actor.id,
    action: 'AVAILABILITY_REMOVED',
    entityType: 'DoctorAvailability',
    entityId: windowId,
  });
  return { removed: true, id: windowId };
}

async function listLeaves(actor) {
  const doctor = await requireDoctor(actor);
  const leaves = await getDb().doctorLeave.findMany({
    where: { doctorId: doctor.id },
    orderBy: { startDate: 'asc' },
  });
  return {
    leaves: leaves.map((leave) => ({
      id: leave.id,
      startDate: leave.startDate.toISOString().slice(0, 10),
      endDate: leave.endDate.toISOString().slice(0, 10),
      reason: leave.reason,
    })),
  };
}

async function createLeave(actor, { startDate, endDate, reason }) {
  const doctor = await requireDoctor(actor);
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw ApiError.badRequest('INVALID_LEAVE_DATES', 'Dates must be YYYY-MM-DD');
  }
  if (end < start) throw ApiError.badRequest('INVALID_LEAVE_DATES', 'endDate must not be before startDate');

  const overlapping = await doctorRepo.listLeaves(doctor.id, start, end);
  if (overlapping.length > 0) {
    throw ApiError.conflict('LEAVE_OVERLAPS', 'These dates overlap an existing leave request');
  }

  const created = await doctorRepo.createLeave(doctor.id, {
    startDate: start,
    endDate: new Date(end.getTime() + 24 * 60 * 60 * 1000 - 1),
    reason: reason ? String(reason).slice(0, 300) : null,
  });

  await auditLogRepo.create({
    actorId: actor.id,
    action: 'LEAVE_REQUESTED',
    entityType: 'DoctorLeave',
    entityId: created.id,
    metaJson: { startDate, endDate },
  });

  return {
    id: created.id,
    startDate,
    endDate,
    reason: created.reason,
    note: 'Slots inside leave windows are hidden from patients immediately.',
  };
}

async function removeLeave(actor, leaveId) {
  const doctor = await requireDoctor(actor);
  const existing = await doctorRepo.findLeaveById(leaveId);
  if (!existing || existing.doctorId !== doctor.id) throw ApiError.notFound('LEAVE_NOT_FOUND');
  await doctorRepo.deleteLeave(leaveId);
  return { removed: true, id: leaveId };
}

async function stats(actor) {
  const doctor = await requireDoctor(actor);

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);
  const endOfToday = new Date(startOfToday);
  endOfToday.setUTCDate(endOfToday.getUTCDate() + 1);
  const inSevenDays = new Date(endOfToday);
  inSevenDays.setUTCDate(inSevenDays.getUTCDate() + 6);

  const [todayTotal, upcomingWeek, completedTotal, cancelledTotal, patientCount] = await Promise.all([
    doctorRepo.countAppointmentsBetween(doctor.id, startOfToday, endOfToday, ['PENDING', 'CONFIRMED', 'COMPLETED']),
    doctorRepo.countAppointmentsBetween(doctor.id, endOfToday, inSevenDays, ['PENDING', 'CONFIRMED']),
    doctorRepo.countAppointments(doctor.id, ['COMPLETED']),
    doctorRepo.countAppointments(doctor.id, ['CANCELLED']),
    getDb().appointment
      .findMany({ where: { doctorId: doctor.id }, select: { patientId: true }, distinct: ['patientId'] })
      .then((rows) => rows.length),
  ]);

  return {
    todayAppointments: todayTotal,
    upcomingNext7Days: upcomingWeek,
    completedAllTime: completedTotal,
    cancelledAllTime: cancelledTotal,
    distinctPatients: patientCount,
    generatedAt: now.toISOString(),
  };
}

module.exports = {
  requireDoctor,
  getMyProfile,
  updateMyProfile,
  listAvailability,
  addAvailability,
  updateAvailabilityWindow,
  removeAvailability,
  listLeaves,
  createLeave,
  removeLeave,
  stats,
};
