const { getDb } = require('../config/database');

module.exports = {
  create(data) {
    return getDb().notification.create({ data });
  },

  createMany(rows) {
    return getDb().notification.createMany({ data: rows });
  },

  findById(id) {
    return getDb().notification.findUnique({ where: { id } });
  },

  update(id, data) {
    return getDb().notification.update({ where: { id }, data });
  },

  listForUser(userId, { unreadOnly, skip, take } = {}) {
    return getDb().notification.findMany({
      where: { userId, ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    });
  },

  countUnread(userId) {
    return getDb().notification.count({ where: { userId, readAt: null } });
  },

  markAllReadForUser(userId) {
    return getDb().notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date(), status: 'READ' },
    });
  },

  deleteReadForUser(userId) {
    return getDb().notification.deleteMany({ where: { userId, readAt: { not: null } } });
  },

  countForKind(kind, relatedId) {
    return getDb().notification.count({ where: { kind, relatedId } });
  },
};
