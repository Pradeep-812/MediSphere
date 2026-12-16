const { getDb } = require('../config/database');

module.exports = {
  create(data) {
    return getDb().auditLog.create({ data });
  },

  list({ skip, take, filters = {} } = {}) {
    return getDb().auditLog.findMany({
      where: buildWhere(filters),
      include: { actor: { select: { id: true, name: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    });
  },

  count(filters = {}) {
    return getDb().auditLog.count({ where: buildWhere(filters) });
  },
};

function buildWhere({ action, entityType, actorId } = {}) {
  const where = {};
  if (action) where.action = { contains: String(action), mode: 'insensitive' };
  if (entityType) where.entityType = { equals: String(entityType), mode: 'insensitive' };
  if (actorId) where.actorId = String(actorId);
  return where;
}
