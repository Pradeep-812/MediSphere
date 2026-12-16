const { getDb } = require('../config/database');

const DOCTOR_INCLUDE = {
  user: { select: { id: true, name: true, email: true, isActive: true } },
  specialty: true,
  qualifications: { orderBy: { year: 'desc' } },
  locations: { include: { hospital: true }, orderBy: { isPrimary: 'desc' } },
  availability: { orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] },
};

module.exports = {
  include: DOCTOR_INCLUDE,

  findByUserId(userId) {
    return getDb().doctorProfile.findUnique({ where: { userId }, include: DOCTOR_INCLUDE });
  },

  findById(id) {
    return getDb().doctorProfile.findUnique({ where: { id }, include: DOCTOR_INCLUDE });
  },

  list(where) {
    return getDb().doctorProfile.findMany({ where, include: DOCTOR_INCLUDE, orderBy: { createdAt: 'desc' } });
  },

  listPending() {
    return getDb().doctorProfile.findMany({
      where: { verificationStatus: 'PENDING' },
      include: DOCTOR_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
  },

  update(id, data) {
    return getDb().doctorProfile.update({ where: { id }, data, include: DOCTOR_INCLUDE });
  },

  setVerification(id, { verificationStatus, verifiedAt, verifiedById }) {
    return getDb().doctorProfile.update({
      where: { id },
      data: { verificationStatus, verifiedAt, verifiedById },
    });
  },

  listAvailability(doctorId) {
    return getDb().doctorAvailability.findMany({
      where: { doctorId, isActive: true },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
  },

  findAvailabilityById(id) {
    return getDb().doctorAvailability.findUnique({ where: { id } });
  },

  createAvailability(doctorId, data) {
    return getDb().doctorAvailability.create({ data: { ...data, doctorId } });
  },

  updateAvailability(id, data) {
    return getDb().doctorAvailability.update({ where: { id }, data });
  },

  deactivateAvailability(id) {
    return getDb().doctorAvailability.update({ where: { id }, data: { isActive: false } });
  },

  findLeaveById(id) {
    return getDb().doctorLeave.findUnique({ where: { id } });
  },

  createLeave(doctorId, data) {
    return getDb().doctorLeave.create({ data: { ...data, doctorId } });
  },

  deleteLeave(id) {
    return getDb().doctorLeave.delete({ where: { id } });
  },

  countAppointmentsBetween(doctorId, start, end, statuses) {
    return getDb().appointment.count({
      where: { doctorId, scheduledAt: { gte: start, lt: end }, status: { in: statuses } },
    });
  },

  countAppointments(doctorId, statuses) {
    return getDb().appointment.count({
      where: { doctorId, status: { in: statuses } },
    });
  },

  listLeaves(doctorId, from, to) {
    return getDb().doctorLeave.findMany({
      where: {
        doctorId,
        startDate: { lt: to },
        endDate: { gte: from },
      },
    });
  },

  countByVerification(status) {
    return getDb().doctorProfile.count({ where: { verificationStatus: status } });
  },

  count() {
    return getDb().doctorProfile.count();
  },
};
