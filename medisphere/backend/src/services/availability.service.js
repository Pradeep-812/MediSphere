const doctorRepo = require('../repositories/doctor.repository');
const appointmentRepo = require('../repositories/appointment.repository');
const ApiError = require('../utils/ApiError');

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const WEEKDAYS_UTC = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function assertValidDate(dateStr) {
  if (!DATE_PATTERN.test(dateStr || '')) {
    throw ApiError.badRequest('INVALID_DATE', 'date must be formatted YYYY-MM-DD');
  }
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw ApiError.badRequest('INVALID_DATE', 'date is not a real calendar date');
  }
  return parsed;
}

function parseSlotLabel(label) {
  const trimmed = String(label || '').trim();

  const twelveHour = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (twelveHour) {
    let hours = parseInt(twelveHour[1], 10) % 12;
    if (twelveHour[3].toUpperCase() === 'PM') hours += 12;
    const minutes = parseInt(twelveHour[2], 10);
    return { hours, minutes };
  }

  const twentyFour = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (twentyFour) {
    return { hours: parseInt(twentyFour[1], 10), minutes: parseInt(twentyFour[2], 10) };
  }

  throw ApiError.badRequest('INVALID_TIME', `time "${label}" must be like "09:30" or "02:30 PM"`);
}

function formatSlotLabel(hours, minutes) {
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 === 0 ? 12 : hours % 12;
  return `${String(displayHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

function buildScheduledAt(dateStr, timeLabel) {
  const { hours, minutes } = parseSlotLabel(timeLabel);
  if (hours > 23 || minutes > 59) throw ApiError.badRequest('INVALID_TIME', 'time is out of range');
  const scheduledAt = new Date(`${dateStr}T00:00:00.000Z`);
  scheduledAt.setUTCMinutes(hours * 60 + minutes);
  return scheduledAt;
}

function dayBounds(dateStr) {
  const start = new Date(`${dateStr}T00:00:00.000Z`);
  const end = new Date(start.getTime());
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

function computeSlots(windows, bookedIsoSet, dateStr) {
  const slots = [];
  for (const window of windows) {
    const [startH, startM] = window.startTime.split(':').map(Number);
    const [endH, endM] = window.endTime.split(':').map(Number);
    const stepMinutes = window.slotMinutes || 30;
    let cursor = startH * 60 + startM;
    const end = endH * 60 + endM;
    while (cursor < end) {
      const hours = Math.floor(cursor / 60);
      const minutes = cursor % 60;
      const iso = new Date(`${dateStr}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00.000Z`).toISOString();
      if (!bookedIsoSet.has(iso)) slots.push(formatSlotLabel(hours, minutes));
      cursor += stepMinutes;
    }
  }
  return [...new Set(slots)];
}

function filterPastSlots(slots, dateStr) {
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  if (dateStr !== todayStr) return slots;
  const nowMinutes = today.getUTCHours() * 60 + today.getUTCMinutes();
  return slots.filter((slot) => {
    const { hours, minutes } = parseSlotLabel(slot);
    return hours * 60 + minutes > nowMinutes;
  });
}

async function getAvailability({ doctorId, date, mode }) {
  const dayStart = assertValidDate(date);

  const doctor = await doctorRepo.findById(doctorId);
  if (!doctor || !doctor.user.isActive) throw ApiError.notFound('DOCTOR_NOT_FOUND');

  const weekday = dayStart.getUTCDay();
  const wantedMode =
    !mode || mode === 'all' ? null : mode === 'online' ? 'VIDEO' : mode === 'in-person' ? 'IN_PERSON' : mode;

  let windows = (await doctorRepo.listAvailability(doctorId)).filter(
    (window) => window.dayOfWeek === weekday && (!wantedMode || window.mode === wantedMode)
  );

  if (windows.length === 0) {
    const names = WEEKDAYS_UTC.join('/');
    return {
      doctorId,
      date,
      timezone: 'UTC',
      reason: windows.length === 0 && weekday !== undefined ? `NO_CLINIC_DAY (${names}[${weekday}] not scheduled)` : undefined,
      slots: [],
    };
  }

  const { start, end } = dayBounds(date);
  const leaves = await doctorRepo.listLeaves(doctorId, start, end);
  if (leaves.length > 0) {
    return { doctorId, date, timezone: 'UTC', reason: 'DOCTOR_ON_LEAVE', slots: [] };
  }

  const booked = await appointmentRepo.listBookedBetween(doctorId, start, end);
  const bookedSet = new Set(booked.map((row) => row.scheduledAt.toISOString()));

  let slots = computeSlots(windows, bookedSet, date);
  slots = filterPastSlots(slots, date);

  return { doctorId, date, timezone: 'UTC', slots };
}

module.exports = {
  getAvailability,
  assertValidDate,
  parseSlotLabel,
  formatSlotLabel,
  buildScheduledAt,
  dayBounds,
};
