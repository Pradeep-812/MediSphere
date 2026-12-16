const { getDb } = require('../config/database');

const APPOINTMENT_INCLUDE = {
  patient: { include: { user: { select: { id: true, name: true, email: true } } } },
  doctor: { include: { user: { select: { id: true, name: true } }, specialty: true } },
  session: true,
};

const ACTIVE_STATUSES = ['PENDING', 'CONFIRMED', 'COMPLETED'];

module.exports = {
  activeStatuses: ACTIVE_STATUSES,

  findBySlotKey(slotKey) {
    return getDb().appointment.findUnique({ where: { slotKey } });
  },

  findById(id) {
    return getDb().appointment.findUnique({ where: { id }, include: APPOINTMENT_INCLUDE });
  },

  create(data) {
    return getDb().appointment.create({ data, include: APPOINTMENT_INCLUDE });
  },

  update(id, data) {
    return getDb().appointment.update({ where: { id }, data, include: APPOINTMENT_INCLUDE });
  },

  listForPatient(patientId, { from, to, statuses } = {}) {
    return getDb().appointment.findMany({
      where: {
        patientId,
        ...(statuses ? { status: { in: statuses } } : {}),
        ...(from || to ? { scheduledAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
      },
      include: APPOINTMENT_INCLUDE,
      orderBy: { scheduledAt: 'asc' },
    });
  },

  listForDoctor(doctorId, { from, to, statuses } = {}) {
    return getDb().appointment.findMany({
      where: {
        doctorId,
        ...(statuses ? { status: { in: statuses } } : {}),
        ...(from || to ? { scheduledAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
      },
      include: APPOINTMENT_INCLUDE,
      orderBy: { scheduledAt: 'asc' },
    });
  },

  listBookedBetween(doctorId, rangeStart, rangeEnd) {
    return getDb().appointment.findMany({
      where: {
        doctorId,
        status: { in: ACTIVE_STATUSES },
        scheduledAt: { gte: rangeStart, lt: rangeEnd },
      },
      select: { scheduledAt: true },
    });
  },

  countBetween(start, end) {
    return getDb().appointment.count({
      where: { scheduledAt: { gte: start, lt: end }, status: { in: ACTIVE_STATUSES } },
    });
  },
};
