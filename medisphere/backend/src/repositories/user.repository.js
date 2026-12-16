const { getDb } = require('../config/database');

module.exports = {
  findByEmail(email) {
    return getDb().user.findUnique({ where: { email } });
  },

  findById(id) {
    return getDb().user.findUnique({ where: { id } });
  },

  create(data) {
    return getDb().user.create({ data });
  },

  update(id, data) {
    return getDb().user.update({
      where: { id },
      data,
      select: { id: true, name: true, email: true, role: true, phone: true },
    });
  },

  count() {
    return getDb().user.count();
  },
};
