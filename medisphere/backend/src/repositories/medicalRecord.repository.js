const { getDb } = require('../config/database');

module.exports = {
  create(data) {
    return getDb().medicalRecord.create({
      data,
      include: {
        patient: { include: { user: { select: { id: true, name: true } } } },
        uploadedBy: { select: { id: true, name: true } },
      },
    });
  },

  findById(id) {
    return getDb().medicalRecord.findUnique({
      where: { id },
      include: {
        patient: { include: { user: { select: { id: true, name: true, email: true } } } },
        uploadedBy: { select: { id: true, name: true } },
      },
    });
  },

  listForPatient(patientId, { type, skip, take }) {
    return getDb().medicalRecord.findMany({
      where: { patientId, ...(type ? { type } : {}) },
      include: {
        patient: { include: { user: { select: { id: true, name: true } } } },
        uploadedBy: { select: { id: true, name: true } },
      },
      orderBy: { recordDate: 'desc' },
      skip,
      take,
    });
  },

  listAll({ type, skip, take }) {
    return getDb().medicalRecord.findMany({
      where: type ? { type } : {},
      include: {
        patient: { include: { user: { select: { id: true, name: true } } } },
        uploadedBy: { select: { id: true, name: true } },
      },
      orderBy: { recordDate: 'desc' },
      skip,
      take,
    });
  },
};
