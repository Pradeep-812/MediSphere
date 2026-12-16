const { getDb } = require('../config/database');

const PROFILE_INCLUDE = {
  user: { select: { id: true, name: true, email: true, role: true, phone: true, isActive: true, createdAt: true } },
};

module.exports = {
  findByUserId(userId) {
    return getDb().patientProfile.findUnique({
      where: { userId },
      include: PROFILE_INCLUDE,
    });
  },

  findById(id) {
    return getDb().patientProfile.findUnique({ where: { id }, include: PROFILE_INCLUDE });
  },

  create(data) {
    return getDb().patientProfile.create({ data });
  },

  update(id, data) {
    return getDb().patientProfile.update({ where: { id }, data });
  },

  list({ q, skip, take }) {
    const where = q
      ? {
          OR: [
            { user: { name: { contains: q, mode: 'insensitive' } } },
            { user: { email: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {};
    return getDb().patientProfile.findMany({
      where,
      include: PROFILE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    });
  },

  createHistory(patientId, data) {
    return getDb().patientHistoryEntry.create({ data: { ...data, patientId } });
  },

  listHistory(patientId) {
    return getDb().patientHistoryEntry.findMany({
      where: { patientId },
      orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
    });
  },

  findHistoryEntry(entryId) {
    return getDb().patientHistoryEntry.findUnique({ where: { id: entryId } });
  },
};
